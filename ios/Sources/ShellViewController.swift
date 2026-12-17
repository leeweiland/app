import AVFoundation
import Combine
import UIKit
import WebKit

/// Camera preview underneath, the web app on top (transparent), and a small JS bridge between them.
///
/// JS → native: window.webkit.messageHandlers.tp.postMessage({cmd, ...})
///   ready                         page loaded; native answers with state + any legacy scripts
///   camera   {on, options}        start/stop the front camera (options: want4K fps cinematic hdr blur mirrorRecording)
///   options  {options}            apply new camera options
///   preview  {show}               show/hide the camera picture behind the words
///   record   {on}                 start/stop recording (saves to Files › Prompter, + Photos if savePhotos)
///   savePhotos {on}               also copy each take to Photos
///   export                        "Save to…" folder picker for the newest take (plain file copy, no re-render)
///   voice    {on, hints}          VoiceGlide speech recognition on/off
///   focus    {x, y}               focus on that screen point (until autofocus)
///   autofocus                     focus follows the face again
///   haptic                        light tap
///   legacyDone                    legacy scripts were taken over by the web app
/// native → JS: window.tpState(state), window.tpSpeech(text, segment), window.tpLegacy(scripts), window.tpActive()
final class ShellViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {

    static weak var current: ShellViewController?
    static var pendingURL: URL?

    static let defaultServer = "https://pra-teleprompter-production.up.railway.app"

    private let camera = CameraController()
    private let speech = SpeechController()
    private let previewHost = PreviewHostView()
    private var web: WKWebView!
    private var bag = Set<AnyCancellable>()
    private var cameraOn = false
    private var showPreview = true
    private var speechProblem: String?
    private var triedCache = false

    private var server: String {
        get { UserDefaults.standard.string(forKey: "serverURL") ?? Self.defaultServer }
        set { UserDefaults.standard.set(newValue, forKey: "serverURL") }
    }
    private var key: String {
        get { UserDefaults.standard.string(forKey: "accessKey") ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: "accessKey") }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        Self.current = self
        view.backgroundColor = .black

        previewHost.frame = view.bounds
        previewHost.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        previewHost.previewLayer = camera.previewLayer
        previewHost.isHidden = true
        view.addSubview(previewHost)

        let ucc = WKUserContentController()
        ucc.add(WeakHandler(self), name: "tp")
        let cfg = WKWebViewConfiguration()
        cfg.userContentController = ucc
        cfg.allowsInlineMediaPlayback = true
        cfg.websiteDataStore = .default()
        web = WKWebView(frame: view.bounds, configuration: cfg)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.bounces = false
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        if #available(iOS 16.4, *) { web.isInspectable = true }
        view.addSubview(web)

        speech.onText = { [weak self] text, seg in self?.js("window.tpSpeech && window.tpSpeech(\(Self.json(text)), \(seg))") }
        speech.onProblem = { [weak self] msg in self?.speechProblem = msg; self?.sendState() }
        speech.onStatus = { [weak self] st in self?.js("window.tpVoice && window.tpVoice(\(Self.json(st)))") }
        let sp = speech
        camera.onAudio = { sb in sp.append(sb) }

        camera.objectWillChange
            .debounce(for: .milliseconds(30), scheduler: RunLoop.main)
            .sink { [weak self] _ in self?.sendState() }
            .store(in: &bag)

        NotificationCenter.default.addObserver(self, selector: #selector(becameActive), name: UIApplication.didBecomeActiveNotification, object: nil)

        if let u = Self.pendingURL { Self.pendingURL = nil; handle(url: u) } else { loadApp() }
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { cameraOn }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .allButUpsideDown }

    override func viewWillTransition(to size: CGSize, with coordinator: UIViewControllerTransitionCoordinator) {
        super.viewWillTransition(to: size, with: coordinator)
        coordinator.animate(alongsideTransition: nil) { [weak self] _ in self?.sendState() }
    }

    @objc private func becameActive() { js("window.tpActive && window.tpActive()") }

    // MARK: loading

    private func loadApp() {
        var s = server
        while s.hasSuffix("/") { s.removeLast() }
        var str = s + "/app.html"
        if !key.isEmpty { str += "#k=" + key }
        guard let url = URL(string: str) else { return }
        triedCache = false
        web.load(URLRequest(url: url, cachePolicy: .useProtocolCachePolicy, timeoutInterval: 15))
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Offline: fall back to the cached copy of the app.
        guard !triedCache, let url = webView.url ?? URL(string: server + "/app.html") else { return showOffline() }
        triedCache = true
        webView.load(URLRequest(url: url, cachePolicy: .returnCacheDataDontLoad, timeoutInterval: 10))
    }

    private func showOffline() {
        let html = """
        <html><body style="background:#000;color:#fff;font-family:-apple-system;display:flex;height:100vh;align-items:center;justify-content:center;text-align:center;margin:0">
        <div><h2 style="letter-spacing:.06em">NO CONNECTION</h2><p style="color:#9a9aa5">Couldn't reach the teleprompter server.</p>
        <a href="#" onclick="window.webkit.messageHandlers.tp.postMessage({cmd:'reload'});return false" style="color:#009bff;font-weight:700">Try again</a></div></body></html>
        """
        web.loadHTMLString(html, baseURL: nil)
    }

    func handle(url: URL) {
        guard url.scheme == "prateleprompter", let c = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        let items = c.queryItems ?? []
        if let k = items.first(where: { $0.name == "k" })?.value, !k.isEmpty { key = k }
        if let u = items.first(where: { $0.name == "u" })?.value, u.hasPrefix("https://") { server = u }
        if web == nil { Self.pendingURL = url; return }
        loadApp()
    }

    // MARK: JS alert / confirm

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        present(a, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "OK", style: .destructive) { _ in completionHandler(true) })
        present(a, animated: true)
    }

    // MARK: bridge

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { return }
        switch cmd {
        case "ready":
            sendState()
            sendLegacy()
        case "reload":
            loadApp()
        case "camera":
            let on = body["on"] as? Bool ?? false
            let o = options(body["options"])
            if on { startCamera(o) } else { stopCamera() }
        case "options":
            camera.apply(options(body["options"]))
        case "preview":
            showPreview = body["show"] as? Bool ?? true
            previewHost.isHidden = !(cameraOn && showPreview)
        case "record":
            if body["on"] as? Bool ?? false { camera.startRecording() } else { camera.stopRecording() }
        case "savePhotos":
            camera.savePhotos = body["on"] as? Bool ?? false
        case "export":
            exportLastTake()
        case "voice":
            if body["on"] as? Bool ?? false {
                speechProblem = nil
                camera.setAudioFeed(true)
                speech.start(hints: body["hints"] as? [String] ?? [])
            } else {
                speech.stop()
                camera.setAudioFeed(false)
            }
            sendState()
        case "focus":
            if let x = body["x"] as? NSNumber, let y = body["y"] as? NSNumber {
                camera.focusTap(layerPoint: CGPoint(x: x.doubleValue, y: y.doubleValue))
            }
        case "autofocus":
            camera.focusAuto()
        case "haptic":
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case "legacyDone":
            if let f = Self.legacyFile, FileManager.default.fileExists(atPath: f.path) {
                try? FileManager.default.moveItem(at: f, to: f.deletingLastPathComponent().appendingPathComponent("scripts.migrated.json"))
            }
        default: break
        }
    }

    /// One tap: pick a folder (iCloud Drive, Google Drive, a USB drive…) and the original .mov is copied there.
    private func exportLastTake() {
        guard let u = camera.lastTake, FileManager.default.fileExists(atPath: u.path), presentedViewController == nil else { return }
        let picker = UIDocumentPickerViewController(forExporting: [u], asCopy: true)
        present(picker, animated: true)
    }

    private func options(_ any: Any?) -> CameraController.Options {
        var o = CameraController.Options()
        guard let d = any as? [String: Any] else { return o }
        if let v = d["want4K"] as? Bool { o.want4K = v }
        if let v = d["fps"] as? NSNumber { o.fps = v.intValue }
        if let v = d["cinematic"] as? Bool { o.cinematic = v }
        if let v = d["hdr"] as? Bool { o.hdr = v }
        if let v = d["blur"] as? NSNumber { o.blur = v.doubleValue }
        if let v = d["mirrorRecording"] as? Bool { o.mirrorRecording = v }
        return o
    }

    private func startCamera(_ o: CameraController.Options) {
        cameraOn = true
        UIApplication.shared.isIdleTimerDisabled = true
        previewHost.isHidden = !showPreview
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        camera.start(o)
    }

    private func stopCamera() {
        cameraOn = false
        speech.stop()
        camera.setAudioFeed(false)
        UIApplication.shared.isIdleTimerDisabled = false
        previewHost.isHidden = true
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        camera.stop()
        sendState()
    }

    private func sendState() {
        guard web != nil else { return }
        let o = view.window?.windowScene?.interfaceOrientation ?? .portrait
        let landscape = o.isLandscape
        // Front camera is at the top edge in portrait. landscapeRight puts it on the left.
        let side = !landscape ? "top" : (o == .landscapeLeft ? "right" : "left")
        var st: [String: Any] = [
            "native": 5,
            "cameraOn": cameraOn,
            "cameraSide": side,
            "landscape": landscape,
            "format": camera.formatLabel,
            "recording": camera.isRecording,
        ]
        // Where the recorded frame sits on screen (the preview fills the screen and crops), for the thirds grid.
        if cameraOn, camera.ready {
            let r = camera.previewLayer.layerRectConverted(fromMetadataOutputRect: CGRect(x: 0, y: 0, width: 1, height: 1))
            if r.width > 1, r.height > 1 { st["frame"] = [r.origin.x, r.origin.y, r.width, r.height] }
        }
        if let t = camera.recordStart { st["recordingSince"] = t.timeIntervalSince1970 * 1000 }
        if let w = camera.warning { st["warning"] = w }
        if let t = camera.toast { st["toast"] = t }
        if let u = camera.lastTake { st["lastTake"] = u.lastPathComponent }
        if let p = camera.permissionProblem ?? speechProblem { st["problem"] = p }
        js("window.tpState && window.tpState(\(Self.json(st)))")
    }

    // Scripts the old all-native version kept on the phone: hand them to the web app once.
    static var legacyFile: URL? {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.appendingPathComponent("scripts.json")
    }

    private func sendLegacy() {
        guard let f = Self.legacyFile, let data = try? Data(contentsOf: f),
              let text = String(data: data, encoding: .utf8) else { return }
        js("window.tpLegacy && window.tpLegacy(\(text))")
    }

    private func js(_ s: String) {
        DispatchQueue.main.async { self.web?.evaluateJavaScript(s, completionHandler: nil) }
    }

    static func json(_ v: Any) -> String {
        if let s = v as? String {
            let d = (try? JSONSerialization.data(withJSONObject: [s])) ?? Data("[\"\"]".utf8)
            let arr = String(data: d, encoding: .utf8) ?? "[\"\"]"
            return String(arr.dropFirst().dropLast())
        }
        guard let d = try? JSONSerialization.data(withJSONObject: v) else { return "null" }
        return String(data: d, encoding: .utf8) ?? "null"
    }
}

/// Avoids the retain cycle WKUserContentController creates with its handler.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ t: WKScriptMessageHandler) { target = t }
    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(ucc, didReceive: message)
    }
}
