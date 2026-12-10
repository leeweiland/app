import AVFoundation
import Speech

/// iOS 26 speech engine (SpeechAnalyzer + SpeechTranscriber). Unlike SFSpeechRecognizer it does
/// not depend on Siri being on — the old engine failed with "Siri and Dictation are disabled"
/// on Lee's phone even with Dictation on (2026-12-10).
@available(iOS 26.0, *)
final class ModernSpeech {
    var onText: ((String) -> Void)?         // running transcript (finalized tail + what's being said now)
    var onError: ((String) -> Void)?
    private(set) var ready = false

    private var analyzer: SpeechAnalyzer?
    private var transcriber: SpeechTranscriber?
    private var input: AsyncStream<AnalyzerInput>.Continuation?
    private var target: AVAudioFormat?
    private var converter: AVAudioConverter?
    private var resultsTask: Task<Void, Never>?
    private let lock = NSLock()

    static var available: Bool { SpeechTranscriber.isAvailable }

    func start() async {
        do {
            guard let locale = await SpeechTranscriber.supportedLocale(equivalentTo: Locale(identifier: "en-US")) else {
                onError?("speech model: English not supported"); return
            }
            let t = SpeechTranscriber(locale: locale, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [])
            // First use downloads Apple's on-device model (shared with the system).
            if let req = try await AssetInventory.assetInstallationRequest(supporting: [t]) {
                try await req.downloadAndInstall()
            }
            let a = SpeechAnalyzer(modules: [t])
            let fmt = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [t])
            let (stream, cont) = AsyncStream<AnalyzerInput>.makeStream()
            lock.lock()
            transcriber = t; analyzer = a; target = fmt; input = cont; converter = nil
            lock.unlock()
            resultsTask = Task { [weak self] in
                var finalized: [String] = []
                do {
                    for try await r in t.results {
                        let piece = String(r.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                        var text: String
                        if r.isFinal {
                            finalized += piece.split(separator: " ").map(String.init)
                            if finalized.count > 40 { finalized.removeFirst(finalized.count - 40) }
                            text = finalized.joined(separator: " ")
                        } else {
                            text = (finalized.suffix(20) + [piece]).joined(separator: " ")
                        }
                        text = text.trimmingCharacters(in: .whitespaces)
                        if !text.isEmpty { await MainActor.run { self?.onText?(text) } }
                    }
                } catch {
                    await MainActor.run { self?.onError?("analyzer results: \(error.localizedDescription)") }
                }
            }
            try await a.start(inputSequence: stream)
            ready = true
        } catch {
            onError?("analyzer: \(error.localizedDescription)")
        }
    }

    func stop() {
        ready = false
        lock.lock()
        let cont = input, a = analyzer
        input = nil; analyzer = nil; transcriber = nil; converter = nil
        lock.unlock()
        cont?.finish()
        resultsTask?.cancel(); resultsTask = nil
        if let a { Task { await a.cancelAndFinishNow() } }
    }

    /// Mic samples from the camera session.
    func feed(_ sb: CMSampleBuffer) {
        guard let desc = CMSampleBufferGetFormatDescription(sb) else { return }
        let fmt = AVAudioFormat(cmAudioFormatDescription: desc)
        let frames = AVAudioFrameCount(CMSampleBufferGetNumSamples(sb))
        guard frames > 0, let pcm = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frames) else { return }
        pcm.frameLength = frames
        guard CMSampleBufferCopyPCMDataIntoAudioBufferList(sb, at: 0, frameCount: Int32(frames), into: pcm.mutableAudioBufferList) == noErr else { return }
        feed(pcm)
    }

    /// Mic buffers (camera feed or the fallback AVAudioEngine tap). Converted to the analyzer's format.
    func feed(_ buf: AVAudioPCMBuffer) {
        lock.lock()
        guard let cont = input, let target else { lock.unlock(); return }
        if buf.format == target { lock.unlock(); cont.yield(AnalyzerInput(buffer: buf)); return }
        if converter == nil || converter!.inputFormat != buf.format {
            converter = AVAudioConverter(from: buf.format, to: target)
        }
        let conv = converter
        lock.unlock()
        guard let conv else { return }
        let cap = AVAudioFrameCount(Double(buf.frameLength) * target.sampleRate / buf.format.sampleRate) + 64
        guard let out = AVAudioPCMBuffer(pcmFormat: target, frameCapacity: cap) else { return }
        var fed = false
        var err: NSError?
        conv.convert(to: out, error: &err) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true
            status.pointee = .haveData
            return buf
        }
        if err == nil, out.frameLength > 0 { cont.yield(AnalyzerInput(buffer: out)) }
    }
}
