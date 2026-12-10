import AVFoundation
import Speech

/// VoiceGlide: on-device speech recognition. Sends the running transcript to the web app, which
/// matches it against the script and scrolls.
///
/// Audio comes from the camera session's own mic feed (append(_:)), so recognition and recording
/// share one microphone. A separate AVAudioEngine kept going deaf when the camera started or
/// reconfigured (Lee, 2026-12-10), so it's only a fallback now: used when the camera feed sends
/// nothing for 2.5 s.
final class SpeechController {
    var onText: ((String, Int) -> Void)?      // (transcript of the current segment, segment number)
    var onProblem: ((String) -> Void)?
    var onStatus: (([String: Any]) -> Void)?  // once a second while on: what the mic and recognizer are doing

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    private let engine = AVAudioEngine()
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var running = false
    private var segment = 0
    private var hints: [String] = []

    private enum Source: String { case camera, engine }
    private var source: Source = .camera
    private var lastAudio = Date()
    private var startedAt = Date()
    private var audioCount = 0
    private var textCount = 0
    private var lastError = ""
    private var timer: Timer?
    private var modern: AnyObject?          // ModernSpeech on iOS 26 (preferred); nil → SFSpeechRecognizer
    private var modernReady: Bool { if #available(iOS 26.0, *), let m = modern as? ModernSpeech { return m.ready } ; return false }
    private func feedModern(_ buf: AVAudioPCMBuffer) { if #available(iOS 26.0, *), let m = modern as? ModernSpeech { m.feed(buf) } }
    private func feedModern(_ sb: CMSampleBuffer) { if #available(iOS 26.0, *), let m = modern as? ModernSpeech { m.feed(sb) } }
    private var observer: NSObjectProtocol?

    // MARK: on / off

    func start(hints: [String]) {
        self.hints = Array(hints.prefix(100))
        guard !running else { return }
        SFSpeechRecognizer.requestAuthorization { status in
            DispatchQueue.main.async {
                guard status == .authorized else {
                    self.onProblem?("Speech recognition is off. Turn it on in Settings › Prompter.")
                    return
                }
                AVAudioApplication.requestRecordPermission { ok in
                    DispatchQueue.main.async {
                        guard ok else { self.onProblem?("Microphone access is off. Turn it on in Settings › Prompter."); return }
                        guard let r = self.recognizer, r.isAvailable else {
                            self.onProblem?("Speech recognition isn't available right now.")
                            return
                        }
                        self.running = true
                        self.source = .camera
                        self.startedAt = Date()
                        self.lastAudio = Date()
                        self.audioCount = 0; self.textCount = 0; self.lastError = ""
                        if #available(iOS 26.0, *), ModernSpeech.available {
                            let m = ModernSpeech()
                            m.onText = { [weak self] text in
                                guard let self, self.running else { return }
                                self.textCount += 1
                                self.onText?(text, 1)
                            }
                            m.onError = { [weak self, weak m] msg in
                                DispatchQueue.main.async {
                                    guard let self, let m, self.modern === m else { return }
                                    self.lastError = msg
                                    // Fall back to the old engine.
                                    if self.running { m.stop(); self.modern = nil; self.newTask() }
                                }
                            }
                            self.modern = m
                            Task { await m.start() }
                        } else {
                            self.newTask()
                        }
                        self.startTimer()
                    }
                }
            }
        }
    }

    func stop() {
        running = false
        timer?.invalidate(); timer = nil
        if #available(iOS 26.0, *), let m = modern as? ModernSpeech { m.stop() }
        modern = nil
        stopEngine()
        lock.lock()
        task?.cancel(); task = nil
        request?.endAudio(); request = nil
        lock.unlock()
    }

    // MARK: audio in

    /// Mic samples from the camera session (audio queue).
    func append(_ sb: CMSampleBuffer) {
        guard running, source == .camera else { return }
        if modern != nil { feedModern(sb) } else {
            lock.lock(); let req = request; lock.unlock()
            req?.appendAudioSampleBuffer(sb)
        }
        DispatchQueue.main.async { self.lastAudio = Date(); self.audioCount += 1 }
    }

    private func startEngine() {
        stopEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else { lastError = "mic format 0 Hz"; return }
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buf, _ in
            guard let self else { return }
            if self.modern != nil { self.feedModern(buf) } else {
                self.lock.lock(); let req = self.request; self.lock.unlock()
                req?.append(buf)
            }
            DispatchQueue.main.async { self.lastAudio = Date(); self.audioCount += 1 }
        }
        engine.prepare()
        do { try engine.start() } catch { lastError = "engine: \(error.localizedDescription)" }
        if observer == nil {
            observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
                guard let self, self.running, self.source == .engine else { return }
                self.startEngine()
            }
        }
    }

    private func stopEngine() {
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        if let o = observer { NotificationCenter.default.removeObserver(o); observer = nil }
    }

    private func startTimer() {
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            guard let self, self.running else { return }
            let silent = Date().timeIntervalSince(self.lastAudio)
            if silent > 2.5 {
                // No audio arriving: switch source (camera feed → engine), or restart the engine.
                self.source = .engine
                self.lastAudio = Date()
                self.startEngine()
            }
            if self.modern == nil && self.task == nil { self.newTask() }
            self.onStatus?([
                "source": self.source.rawValue,
                "audio": self.audioCount,
                "heard": self.textCount,
                "silent": silent > 1.5,
                "error": self.lastError,
                "engine": self.modern != nil ? (self.modernReady ? "analyzer" : "analyzer-loading") : "sf",
            ])
        }
    }

    // MARK: recognition

    private func newTask() {
        guard running, modern == nil, let recognizer else { return }
        lock.lock()
        task?.cancel()
        request?.endAudio()
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        req.contextualStrings = hints
        request = req
        lock.unlock()
        segment += 1
        let seg = segment
        let t = recognizer.recognitionTask(with: req) { [weak self] result, error in
            guard let self else { return }
            if let r = result {
                let text = r.bestTranscription.formattedString
                DispatchQueue.main.async { self.textCount += 1; self.onText?(text, seg) }
            }
            if error != nil || (result?.isFinal ?? false) {
                DispatchQueue.main.async {
                    if let e = error as NSError?, e.code != 1110, e.code != 216 { self.lastError = "speech \(e.code): \(e.localizedDescription)" }
                    // Segments end on long pauses or time limits: start a fresh one.
                    if self.running && self.segment == seg {
                        self.lock.lock(); self.task = nil; self.lock.unlock()
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { if self.running && self.segment == seg { self.newTask() } }
                    }
                }
            }
        }
        lock.lock(); task = t; lock.unlock()
    }
}
