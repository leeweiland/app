import AVFoundation
import Photos
import UIKit

/// Front (TrueDepth) camera, 4K, Cinematic (iOS 26 capture API), HDR, straight to Photos.
final class CameraController: NSObject, ObservableObject, AVCaptureFileOutputRecordingDelegate, AVCaptureMetadataOutputObjectsDelegate, AVCaptureAudioDataOutputSampleBufferDelegate {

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
    @Published var lastTake: URL?            // newest recording in the app's Files folder
    /// Also put a copy in Photos, so takes show up on the PC in File Explorer (DCIM). Turning it on
    /// also copies every older take from the app's folder that isn't in Photos yet.
    var savePhotos = false {
        didSet { if savePhotos && !oldValue { copyOldTakesToPhotos() } }
    }
    private static let copiedKey = "takesCopiedToPhotos"
    private var copied: Set<String> {
        get { Set(UserDefaults.standard.stringArray(forKey: Self.copiedKey) ?? []) }
        set { UserDefaults.standard.set(Array(newValue), forKey: Self.copiedKey) }
    }

    /// Copies takes in Files › Prompter that were never put in Photos (each once).
    func copyOldTakesToPhotos() {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let files = ((try? FileManager.default.contentsOfDirectory(at: docs, includingPropertiesForKeys: nil)) ?? [])
            .filter { ["mov", "mp4"].contains($0.pathExtension.lowercased()) && !copied.contains($0.lastPathComponent) }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }
        guard !files.isEmpty else { return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                self.show("Photos access is off, so older takes can't go to Photos. Turn it on in iPhone Settings › Prompter.", seconds: 8)
                return
            }
            self.show("Copying \(files.count) older take\(files.count == 1 ? "" : "s") to Photos…", seconds: 6)
            var done = 0
            func next(_ i: Int) {
                guard i < files.count else {
                    self.show(done == files.count ? "\(done) older take\(done == 1 ? "" : "s") now in Photos" : "\(done) of \(files.count) older takes copied to Photos", seconds: 8)
                    return
                }
                let f = files[i]
                PHPhotoLibrary.shared().performChanges({
                    PHAssetCreationRequest.forAsset().addResource(with: .video, fileURL: f, options: nil)
                }) { ok, _ in
                    if ok { done += 1; DispatchQueue.main.async { self.copied.insert(f.lastPathComponent) } }
                    next(i + 1)
                }
            }
            next(0)
        }
    }
    @Published var permissionProblem: String?

    private let queue = DispatchQueue(label: "pra.camera.session")
    private var videoInput: AVCaptureDeviceInput?
    private var audioInput: AVCaptureDeviceInput?
    private let movieOutput = AVCaptureMovieFileOutput()
    private var rotationCoordinator: AVCaptureDevice.RotationCoordinator?
    private var rotationObservation: NSKeyValueObservation?
    private var applied: Options?
    private var micAllowed = false

    // VoiceGlide listens to the camera's own mic feed, so speech recognition and the recording
    // never fight over the microphone (a separate AVAudioEngine went deaf: Lee, 2026-12-10).
    private let audioData = AVCaptureAudioDataOutput()
    private let audioQueue = DispatchQueue(label: "pra.camera.audio")
    var onAudio: ((CMSampleBuffer) -> Void)?

    /// Add/remove the mic feed for VoiceGlide. Never while recording (a session change would stop it).
    func setAudioFeed(_ on: Bool) {
        queue.async {
            let has = self.session.outputs.contains(self.audioData)
            guard on != has, !self.movieOutput.isRecording else { return }
            self.session.beginConfiguration()
            if on {
                if self.audioInput != nil, self.session.canAddOutput(self.audioData) {
                    self.session.addOutput(self.audioData)
                    self.audioData.setSampleBufferDelegate(self, queue: self.audioQueue)
                }
            } else {
                self.session.removeOutput(self.audioData)
            }
            self.session.commitConfiguration()
        }
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        if output === audioData { onAudio?(sampleBuffer) }
    }

    // Focus: by default it follows Lee's face (Cinematic tracks it with strong focus);
    // a tap on the picture focuses there until "auto" is tapped again (Lee, 2026-12-10).
    private let metaOutput = AVCaptureMetadataOutput()
    private let metaQueue = DispatchQueue(label: "pra.camera.meta")
    private var cinematicActive = false
    private var manualFocus = false
    private var faceLocked = false
    private var lastFaceSeen = Date.distantPast
    private var lastFacePoint = CGPoint(x: -1, y: -1)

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

        // Face detection drives focus (and tells Cinematic who to keep sharp).
        if !session.outputs.contains(metaOutput), session.canAddOutput(metaOutput) {
            session.addOutput(metaOutput)
            metaOutput.setMetadataObjectsDelegate(self, queue: metaQueue)
        }
        if session.outputs.contains(metaOutput) {
            let avail = metaOutput.availableMetadataObjectTypes
            var types: [AVMetadataObject.ObjectType] = []
            if #available(iOS 26.0, *), cinematicOn { types = metaOutput.requiredMetadataObjectTypesForCinematicVideoCapture }
            if types.isEmpty { types = [.face] }
            metaOutput.metadataObjectTypes = types.filter { avail.contains($0) }
        }
        cinematicActive = cinematicOn
        faceLocked = false
        if !cinematicOn, (try? device.lockForConfiguration()) != nil {
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
            device.unlockForConfiguration()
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

    // MARK: focus

    /// Faces arrive in device coordinates (0...1). Lock focus on the biggest one unless Lee tapped somewhere.
    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard !manualFocus, videoInput != nil else { return }
        let faces = objects.filter { $0.type == .face }
        guard let face = faces.max(by: { $0.bounds.width * $0.bounds.height < $1.bounds.width * $1.bounds.height }) else {
            if Date().timeIntervalSince(lastFaceSeen) > 1 { faceLocked = false }
            return
        }
        lastFaceSeen = Date()
        let c = CGPoint(x: face.bounds.midX, y: face.bounds.midY)
        if cinematicActive {
            // Cinematic keeps tracking the face once told to; only re-tell it after the face was lost.
            guard !faceLocked else { return }
            faceLocked = true
            setFocus(at: c, cinematicTracking: true)
        } else {
            // Re-aim when the face moved noticeably (continuous AF keeps it sharp in between).
            guard abs(c.x - lastFacePoint.x) > 0.04 || abs(c.y - lastFacePoint.y) > 0.04 else { return }
            lastFacePoint = c
            setFocus(at: c, cinematicTracking: true)
        }
    }

    /// Tap on the picture (layer point, same as screen points).
    func focusTap(layerPoint: CGPoint) {
        let p = previewLayer.captureDevicePointConverted(fromLayerPoint: layerPoint)
        guard p.x >= 0, p.x <= 1, p.y >= 0, p.y <= 1 else { return }
        metaQueue.async {
            self.manualFocus = true
            self.setFocus(at: p, cinematicTracking: true)
        }
    }

    /// Back to following the face.
    func focusAuto() {
        metaQueue.async {
            self.manualFocus = false
            self.faceLocked = false
            self.lastFacePoint = CGPoint(x: -1, y: -1)
            if !self.cinematicActive { self.setFocus(at: CGPoint(x: 0.5, y: 0.5), cinematicTracking: false) }
        }
    }

    private func setFocus(at p: CGPoint, cinematicTracking: Bool) {
        guard let device = videoInput?.device, (try? device.lockForConfiguration()) != nil else { return }
        defer { device.unlockForConfiguration() }
        if #available(iOS 26.0, *), cinematicActive {
            device.setCinematicVideoTrackingFocus(at: p, focusMode: .strong)
            return
        }
        if device.isFocusPointOfInterestSupported {
            device.focusPointOfInterest = p
            if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
            else if device.isFocusModeSupported(.autoFocus) { device.focusMode = .autoFocus }
        }
        if device.isExposurePointOfInterestSupported {
            device.exposurePointOfInterest = p
            if device.isExposureModeSupported(.continuousAutoExposure) { device.exposureMode = .continuousAutoExposure }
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
        // The original file goes straight into Files › On My iPhone › Prompter (no Photos export / re-render).
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let df = DateFormatter(); df.dateFormat = "yyyy-MM-dd HH.mm.ss"
        let dest = docs.appendingPathComponent("PRA \(df.string(from: Date())).mov")
        do {
            try? FileManager.default.removeItem(at: dest)
            try FileManager.default.moveItem(at: outputFileURL, to: dest)
        } catch {
            show("Couldn't save the take: \(error.localizedDescription)"); return
        }
        DispatchQueue.main.async { self.lastTake = dest }
        guard savePhotos else { show("Saved to Files › Prompter · tap to send it to a folder", seconds: 8); return }
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else {
                self.show("Saved to Files › Prompter. Photos access is off, so no Photos copy.")
                return
            }
            PHPhotoLibrary.shared().performChanges({
                let req = PHAssetCreationRequest.forAsset()
                req.addResource(with: .video, fileURL: dest, options: nil)   // copy, the Files original stays
            }) { saved, err in
                if saved { DispatchQueue.main.async { self.copied.insert(dest.lastPathComponent) } }
                self.show(saved ? "Saved to Files › Prompter and Photos · tap to send it to a folder" : "Saved to Files › Prompter. Photos copy failed: \(err?.localizedDescription ?? "unknown")", seconds: 8)
            }
        }
    }

    private func show(_ msg: String, seconds: Double = 3) {
        DispatchQueue.main.async {
            self.toast = msg
            DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { if self.toast == msg { self.toast = nil } }
        }
    }
}
