import Foundation
import UIKit
import PushKit
import CallKit
import AVFoundation

// Incoming video calls ring like a real phone call (CallKit), even with the
// app killed and notifications turned off: the server sends a PushKit VoIP
// push (apns.js sendApnsVoipPush), which wakes the app and must be reported
// to CallKit straight away -- iOS stops delivering VoIP pushes to apps that
// don't.
//
// Lives in the App target (copied in by codemagic.yaml, started from
// AppDelegate at launch) so it runs even when iOS launches the app in the
// background for a push and no web view exists yet. It talks to the web
// app only through the PraSteps plugin, by notification name + UserDefaults
// (no module import between the two):
//   "praVoipToken"  (UserDefaults)  this phone's VoIP token, hex
//   "praCallPending"(UserDefaults)  an answer waiting for the web app to join
//   PraVoipToken / PraCallAction    posted for the plugin to tell JS
//   PraEndNativeCall                posted by the plugin: the web app took the
//                                   call over (or declined it in-app), stop ringing
final class PraCallManager: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
    static let shared = PraCallManager()

    private var registry: PKPushRegistry?
    private let provider: CXProvider
    private struct Ring { let callId: String; let conversationId: String; let callerName: String; let userId: String; let sig: String; let declineUrl: String; var answered: Bool }
    private var calls: [UUID: Ring] = [:]

    private override init() {
        let cfg = CXProviderConfiguration()
        cfg.supportsVideo = true
        cfg.maximumCallGroups = 1
        cfg.maximumCallsPerCallGroup = 1
        cfg.supportedHandleTypes = [.generic]
        cfg.includesCallsInRecents = false
        cfg.ringtoneSound = "ring.wav"
        provider = CXProvider(configuration: cfg)
        super.init()
        provider.setDelegate(self, queue: nil)
        NotificationCenter.default.addObserver(forName: Notification.Name("PraEndNativeCall"), object: nil, queue: .main) { [weak self] n in
            guard let self = self, let id = n.userInfo?["callId"] as? String, let uuid = UUID(uuidString: id) else { return }
            self.calls[uuid] = nil
            self.provider.reportCall(with: uuid, endedAt: nil, reason: .answeredElsewhere)
        }
    }

    func start() {
        let r = PKPushRegistry(queue: .main)
        r.delegate = self
        r.desiredPushTypes = [.voIP]
        registry = r
    }

    // MARK: PushKit

    func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
        let token = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(token, forKey: "praVoipToken")
        NotificationCenter.default.post(name: Notification.Name("PraVoipToken"), object: nil, userInfo: ["token": token])
    }

    func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
        UserDefaults.standard.removeObject(forKey: "praVoipToken")
    }

    func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
        let d = payload.dictionaryPayload
        let kind = d["kind"] as? String ?? "ring"
        let callId = d["callId"] as? String ?? ""
        let uuid = UUID(uuidString: callId) ?? UUID()

        if kind == "cancel" {
            if let ring = calls[uuid] {
                // Already answered here and waiting for the app to open:
                // keep it, the answer still goes through.
                if !ring.answered {
                    calls[uuid] = nil
                    provider.reportCall(with: uuid, endedAt: nil, reason: (d["reason"] as? String) == "answeredElsewhere" ? .answeredElsewhere : .remoteEnded)
                }
                completion()
                return
            }
            // iOS requires a call to be reported for every VoIP push, even
            // a stop for a ring this phone no longer shows: report and end it.
            let u = CXCallUpdate()
            u.remoteHandle = CXHandle(type: .generic, value: "PRA")
            u.hasVideo = true
            provider.reportNewIncomingCall(with: uuid, update: u) { _ in
                self.provider.reportCall(with: uuid, endedAt: nil, reason: .remoteEnded)
                completion()
            }
            return
        }

        let name = (d["callerName"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "PRA"
        let ring = Ring(callId: callId, conversationId: d["conversationId"] as? String ?? "", callerName: name,
                        userId: d["userId"] as? String ?? "", sig: d["sig"] as? String ?? "",
                        declineUrl: d["declineUrl"] as? String ?? "", answered: false)
        let u = CXCallUpdate()
        u.remoteHandle = CXHandle(type: .generic, value: name)
        u.localizedCallerName = name
        u.hasVideo = true
        u.supportsHolding = false
        u.supportsGrouping = false
        u.supportsUngrouping = false
        u.supportsDTMF = false
        // A repeat ring for a call already on screen: report it again (iOS
        // wants a report per push; CallKit just says it already exists).
        let repeatRing = calls[uuid] != nil
        if !repeatRing { calls[uuid] = ring }
        provider.reportNewIncomingCall(with: uuid, update: u) { error in
            if error != nil && !repeatRing { self.calls[uuid] = nil }
            completion()
        }
        if repeatRing { return }
        // Server stops ringing after 60s; this is the backstop if that
        // stop push never arrives.
        DispatchQueue.main.asyncAfter(deadline: .now() + 65) {
            if let r = self.calls[uuid], !r.answered {
                self.calls[uuid] = nil
                self.provider.reportCall(with: uuid, endedAt: nil, reason: .unanswered)
            }
        }
    }

    // MARK: CallKit

    func providerDidReset(_ provider: CXProvider) {
        calls.removeAll()
    }

    func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
        guard var ring = calls[action.callUUID] else { action.fail(); return }
        ring.answered = true
        calls[action.callUUID] = ring
        // The web app joins the Daily call itself (and then ends this
        // CallKit call to free the mic) -- right away if it's running,
        // else as soon as the app opens.
        UserDefaults.standard.set([
            "action": "answer", "callId": ring.callId, "conversationId": ring.conversationId,
            "callerName": ring.callerName, "at": Date().timeIntervalSince1970,
        ], forKey: "praCallPending")
        NotificationCenter.default.post(name: Notification.Name("PraCallAction"), object: nil)
        action.fulfill()
    }

    func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
        if let ring = calls.removeValue(forKey: action.callUUID) {
            // Hung up from the native screen before the app ever joined
            // (declined, or answered then hung up from the lock screen):
            // tell the server it's a decline.
            if let pending = UserDefaults.standard.dictionary(forKey: "praCallPending"), pending["callId"] as? String == ring.callId {
                UserDefaults.standard.removeObject(forKey: "praCallPending")
            }
            sendDecline(ring)
        }
        action.fulfill()
    }

    func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {}
    func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {}

    private func sendDecline(_ ring: Ring) {
        guard let url = URL(string: ring.declineUrl), !ring.sig.isEmpty else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["callId": ring.callId, "userId": ring.userId, "sig": ring.sig])
        var bg: UIBackgroundTaskIdentifier = .invalid
        let finish = { if bg != .invalid { UIApplication.shared.endBackgroundTask(bg); bg = .invalid } }
        bg = UIApplication.shared.beginBackgroundTask { finish() }
        URLSession.shared.dataTask(with: req) { _, _, _ in DispatchQueue.main.async { finish() } }.resume()
    }
}
