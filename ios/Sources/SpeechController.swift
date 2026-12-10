import AVFoundation
import Speech

/// VoiceGlide: on-device speech recognition from the mic. Sends the running transcript to the web
/// app, which matches it against the script and scrolls. Keeps restarting while it's on.
final class SpeechController {
    var onText: ((String, Int) -> Void)?      // (transcript of the current segment, segment number)
    var onProblem: ((String) -> Void)?

    private let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var running = false
    private var segment = 0
    private var hints: [String] = []
    // The camera shares the mic. When it reconfigures or starts recording, iOS stops this engine
    // without an error and VoiceGlide goes deaf (Lee, 2026-12-10: "it doesn't go with my speech").
    // So: restart on configuration changes, and a watchdog restarts it if no audio arrives.
    private var lastBuffer = Date()
    private var watchdog: Timer?
    private var observer: NSObjectProtocol?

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
                        self.running = true
                        self.startEngine()
                        self.startWatchdog()
                    }
                }
            }
        }
    }

    func stop() {
        running = false
        watchdog?.invalidate(); watchdog = nil
        if let o = observer { NotificationCenter.default.removeObserver(o); observer = nil }
        task?.cancel(); task = nil
        request?.endAudio(); request = nil
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
    }

    private func startWatchdog() {
        if observer == nil {
            observer = NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
                self?.restartEngine()
            }
        }
        watchdog?.invalidate()
        lastBuffer = Date()
        watchdog = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            guard let self, self.running else { return }
            if !self.engine.isRunning || Date().timeIntervalSince(self.lastBuffer) > 1.5 { self.restartEngine() }
        }
    }

    private func restartEngine() {
        guard running else { return }
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        engine.reset()
        lastBuffer = Date()
        startEngine()
    }

    private func startEngine() {
        guard let recognizer, recognizer.isAvailable else {
            onProblem?("Speech recognition isn't available right now.")
            running = false
            return
        }
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else {
            onProblem?("Couldn't open the microphone for VoiceGlide.")
            running = false
            return
        }
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buf, _ in
            guard let self else { return }
            self.lastBuffer = Date()
            self.request?.append(buf)
        }
        engine.prepare()
        do { try engine.start() } catch {
            // Usually the mic is busy for a moment while the camera reconfigures: the watchdog retries.
            return
        }
        if task == nil || request == nil { newTask() }
    }

    private func newTask() {
        guard running, let recognizer else { return }
        task?.cancel()
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
        req.contextualStrings = hints
        request = req
        segment += 1
        let seg = segment
        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            guard let self else { return }
            if let r = result {
                let text = r.bestTranscription.formattedString
                DispatchQueue.main.async { self.onText?(text, seg) }
            }
            if error != nil || (result?.isFinal ?? false) {
                DispatchQueue.main.async {
                    self.task = nil
                    // Recognition segments end on long pauses or time limits: start a fresh one.
                    if self.running && self.segment == seg {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { self.newTask() }
                    }
                }
            }
        }
    }
}
