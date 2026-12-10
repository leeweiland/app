import AVFoundation
import Photos
import UIKit

/// Front (TrueDepth) camera, 4K, Cinematic (iOS 26 capture API), HDR, straight to Photos.
final class CameraController: NSObject, ObservableObject, AVCaptureFileOutputRecordingDelegate {

    struct Options: Equatable {
        var want4K = true
        var fps = 30
        var cinematic = true
        var hdr = true
        var blur: Double = 0.5        // 0 = least blur (highest f-number), 1 = most blur
        var mirrorRecording = false
    }

    let session = AVCaptureSession()
    let previewLayer: AVCaptureVideoPreviewLayer

    @Published var ready = false
    @Published var formatLabel = ""          // e.g. "4K · 30 FPS · CINEMATIC · HDR"
    @Published var warning: String?          // shown when something we asked for isn't available
    @Published var isRecording = false
    @Published var recordStart: Date?
    @Published var toast: String?
    @Published var permissionProblem: String?

    private let queue = DispatchQueue(label: "pra.camera.session")
    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private let movieOutput = AVCaptureMovieFileOutput()
    private var rotationCoordinator: AVCaptureDevice.RotationCoordinator?
    private var rotationObservation: NSKeyValueObservation?
    private var applied: Options?
    private var micAllowed = false

    override init() {
        previewLayer = AVCaptureVideoPreviewLayer(session: session)
        previewLayer.videoGravity = .resizeAspectFill
        super.init()
    }

    // MARK: lifecycle

    func start(_ options: Options) {
        Task { @MainActor in
            let cam = await AVCaptureDevice.requestAccess(for: .video)
            micAllowed = await AVCaptureDevice.requestAccess(for: .audio)
            guard cam else {
                permissionProblem = "Camera access is off. Turn it on in Settings › PRA Teleprompter."
                return
            }
            if !micAllowed { warning = "Microphone access is off — video will have no sound." }
            // Share one app audio session so VoiceGlide (AVAudioEngine) can listen while we record.
            let audio = AVAudioSession.sharedInstance()
            try? audio.setCategory(.playAndRecord, mode: .videoRecording, options: [.defaultToSpeaker, .mixWithOthers])
            try? audio.setActive(true)
            queue.async {
                self.session.automaticallyConfiguresApplicationAudioSession = false
                self.session.usesApplicationAudioSession = true
                self.configure(options)
                if !self.session.isRunning { self.session.startRunning() }
                DispatchQueue.main.async { self.ready = true; self.setupRotation() }
            }
        }
    }

    func stop() {
        queue.async {
            if self.movieOutput.isRecording { self.movieOutput.stopRecording() }
            if self.session.isRunning { self.session.stopRunning() }
        }
    }

    func apply(_ options: Options) {
        guard !isRecording else { return }
        queue.async {
            guard self.applied != options else { return }
            self.configure(options)
            DispatchQueue.main.async { self.setupRotation() }
        }
    }

    // MARK: configuration (session queue)

    private func frontCamera() -> AVCaptureDevice? {
        let types: [AVCaptureDevice.DeviceType] = [.builtInTrueDepthCamera, .builtInWideAngleCamera]
        return AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: .front).devices.first
    }

    private func supports(_ f: AVCaptureDevice.Format, fps: Int) -> Bool {
        f.videoSupportedFrameRateRanges.contains { $0.minFrameRate <= Double(fps) + 0.01 && $0.maxFrameRate >= Double(fps) - 0.01 }
    }

    private func width(_ f: AVCaptureDevice.Format) -> Int32 { CMVideoFormatDescriptionGetDimensions(f.formatDescription).width }

    private func isCinematic(_ f: AVCaptureDevice.Format) -> Bool {
        if #available(iOS 26.0, *) { return f.isCinematicVideoCaptureSupported }
        return false
    }

    private func isHDR(_ f: AVCaptureDevice.Format) -> Bool { f.supportedColorSpaces.contains(.HLG_BT2020) }

    /// Best format for what was asked. Order of fallbacks: keep 4K, then keep Cinematic, then HDR.
    private func pickFormat(_ d: AVCaptureDevice, _ o: Options) -> (AVCaptureDevice.Format, String?)? {
        let all = d.formats.filter { supports($0, fps: o.fps) }
        func best(_ list: [AVCaptureDevice.Format]) -> AVCaptureDevice.Format? {
            // prefer HDR (10-bit HLG) when asked, otherwise prefer SDR
            let pref = list.filter { isHDR($0) == o.hdr }
            return (pref.isEmpty ? list : pref).last
        }
        let w: Int32 = o.want4K ? 3840 : 1920
        let sameRes = all.filter { width($0) == w }
        if o.cinematic {
            if let f = best(sameRes.filter(isCinematic)) { return (f, nil) }
            if o.want4K, let f = best(all.filter { width($0) == 1920 && isCinematic($0) }) {
                return (f, "This front camera can't do Cinematic in 4K at \(o.fps) fps — recording 1080p Cinematic.")
            }
            if let f = best(sameRes) {
                return (f, "Cinematic isn't available on this front camera at \(o.fps) fps (needs iOS 26) — recording without it.")
            }
        }
        if let f = best(sameRes) { return (f, nil) }
        if let f = best(all.filter { width($0) == 1920 }) { return (f, "4K at \(o.fps) fps isn't available on the front camera — recording 1080p.") }
        return all.last.map { ($0, nil) }
    }

    private func configure(_ o: Options) {
        session.beginConfiguration()
        defer { session.commitConfiguration() }

        session.sessionPreset = .inputPriority
        session.automaticallyConfiguresCaptureDeviceForWideColor = false

        guard let device = frontCamera() else { post(warning: "No front camera found."); return }

        if videoInput == nil {
            guard let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input) else {
                post(warning: "Couldn't open the front camera."); return
            }
            session.addInput(input)
            videoInput = input
        }
        if audioInput == nil, micAllowed, let mic = AVCaptureDevice.default(for: .audio),
           let ai = try? AVCaptureDeviceInput(device: mic), session.canAddInput(ai) {
            session.addInput(ai)
            audioInput = ai
        }
        if !session.outputs.contains(movieOutput), session.canAddOutput(movieOutput) {
            session.addOutput(movieOutput)
        }
        guard let input = videoInput else { return }

        // Turn Cinematic off before swapping formats.
        if #available(iOS 26.0, *), input.isCinematicVideoCaptureEnabled {
            input.isCinematicVideoCaptureEnabled = false
        }

        guard let picked = pickFormat(device, o) else { post(warning: "No usable camera format."); return }
        let format = picked.0
        var warn = picked.1
        do {
            try device.lockForConfiguration()
            device.activeFormat = format
            if o.hdr && isHDR(format) {
                device.activeColorSpace = .HLG_BT2020
            } else if format.supportedColorSpaces.contains(.P3_D65) {
                device.activeColorSpace = .P3_D65
            } else {
                device.activeColorSpace = .sRGB
            }
            let dur = CMTime(value: 1, timescale: CMTimeScale(o.fps))
            device.activeVideoMinFrameDuration = dur
            device.activeVideoMaxFrameDuration = dur
            device.unlockForConfiguration()
        } catch {
            warn = "Couldn't set the camera format: \(error.localizedDescription)"
        }

        var cinematicOn = false
        if #available(iOS 26.0, *) {
            if o.cinematic && input.isCinematicVideoCaptureSupported {
                input.isCinematicVideoCaptureEnabled = true
                cinematicOn = true
                let lo = format.minSimulatedAperture, hi = format.maxSimulatedAperture
                if hi > lo {
                    // blur 1 = smallest f-number (most background blur)
                    let f = hi - Float(o.blur) * (hi - lo)
                    input.simulatedAperture = min(max(f, lo), hi)
                }
            }
        }

        if let conn = movieOutput.connection(with: .video) {
            if movieOutput.availableVideoCodecTypes.contains(.hevc) {
                movieOutput.setOutputSettings([AVVideoCodecKey: AVVideoCodecType.hevc], for: conn)
            }
            if conn.isVideoMirroringSupported {
                conn.automaticallyAdjustsVideoMirroring = false
                conn.isVideoMirrored = o.mirrorRecording
            }
        }

        let dims = CMVideoFormatDescriptionGetDimensions(format.formatDescription)
        let res = dims.width >= 3840 ? "4K" : dims.width >= 1920 ? "1080P" : "\(dims.height)P"
        var parts = [res, "\(o.fps) FPS"]
        if cinematicOn { parts.append("CINEMATIC") }
        if o.hdr && isHDR(format) { parts.append("HDR") }
        let label = parts.joined(separator: " · ")
        applied = o
        DispatchQueue.main.async {
            self.formatLabel = label
            self.warning = warn ?? (self.micAllowed ? nil : "Microphone access is off — video will have no sound.")
        }
    }

    private func post(warning: String) { DispatchQueue.main.async { self.warning = warning } }

    // MARK: rotation (main)

    private func setupRotation() {
        guard let device = videoInput?.device else { return }
        let rc = AVCaptureDevice.RotationCoordinator(device: device, previewLayer: previewLayer)
        rotationCoordinator = rc
        updatePreviewRotation()
        rotationObservation = rc.observe(\.videoRotationAngleForHorizonLevelPreview, options: [.new]) { [weak self] _, _ in
            DispatchQueue.main.async { self?.updatePreviewRotation() }
        }
    }

    private func updatePreviewRotation() {
        guard let rc = rotationCoordinator, let conn = previewLayer.connection else { return }
        let a = rc.videoRotationAngleForHorizonLevelPreview
        if conn.isVideoRotationAngleSupported(a) { conn.videoRotationAngle = a }
    }

    // MARK: recording

    func startRecording() {
        guard !isRecording else { return }
        let angle = rotationCoordinator?.videoRotationAngleForHorizonLevelCapture
        queue.async {
            guard !self.movieOutput.isRecording else { return }
            if let a = angle, let conn = self.movieOutput.connection(with: .video), conn.isVideoRotationAngleSupported(a) {
                conn.videoRotationAngle = a
            }
            let name = "PRA-\(Int(Date().timeIntervalSince1970)).mov"
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            try? FileManager.default.removeItem(at: url)
            self.movieOutput.startRecording(to: url, recordingDelegate: self)
        }
    }

    func stopRecording() {
        queue.async { if self.movieOutput.isRecording { self.movieOutput.stopRecording() } }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didStartRecordingTo fileURL: URL, from connections: [AVCaptureConnection]) {
        DispatchQueue.main.async {
            self.isRecording = true
            self.recordStart = Date()
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
    }

    func fileOutput(_ output: AVCaptureFileOutput, didFinishRecordingTo outputFileURL: URL, from connections: [AVCaptureConnection], error: Error?) {
        var ok = error == nil
        if let e = error as NSError?, let fine = e.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool { ok = fine }
        DispatchQueue.main.async {
            self.isRecording = false
            self.recordStart = nil
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        }
        guard ok else { show("Recording failed: \(error?.localizedDescription ?? "unknown error")"); return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                self.show("Photos access is off — turn it on in Settings to save videos.")
                return
            }
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetCreationRequest.forAsset()
                let opts = PHAssetResourceCreationOptions()
                opts.shouldMoveFile = true
                req.addResource(with: .video, fileURL: outputFileURL, options: opts)
            }) { saved, err in
                self.show(saved ? "Saved to Photos" : "Couldn't save: \(err?.localizedDescription ?? "unknown")")
            }
        }
    }

    private func show(_ msg: String) {
        DispatchQueue.main.async {
            self.toast = msg
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if self.toast == msg { self.toast = nil } }
        }
    }
}
