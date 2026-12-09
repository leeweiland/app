import SwiftUI
import UIKit

struct PrompterView: View {
    let scriptID: String
    init(scriptID: String) { self.scriptID = scriptID }
    @EnvironmentObject var store: ScriptStore
    @Environment(\.dismiss) private var dismiss
    @StateObject private var camera = CameraController()

    // prompter settings
    @AppStorage("tp.fontSize") private var fontSize: Double = 34
    @AppStorage("tp.speed") private var speed: Double = 45
    @AppStorage("tp.lineSpacing") private var lineSpacing: Double = 0.25
    @AppStorage("tp.mirrorText") private var mirrorText = false
    @AppStorage("tp.band") private var band: Double = 0.45
    @AppStorage("tp.bandLandscape") private var bandLandscape: Double = 0.55
    @AppStorage("tp.dim") private var dim: Double = 0.55
    @AppStorage("tp.readingLine") private var readingLine: Double = 0.2
    @AppStorage("tp.countdown") private var countdown: Int = 3
    @AppStorage("tp.scrollWithRec") private var scrollWithRec = true
    @AppStorage("tp.showPreview") private var showPreview = true
    // camera settings
    @AppStorage("cam.4k") private var want4K = true
    @AppStorage("cam.fps") private var fps: Int = 30
    @AppStorage("cam.cinematic") private var cinematic = true
    @AppStorage("cam.hdr") private var hdr = true
    @AppStorage("cam.blur") private var blur: Double = 0.5
    @AppStorage("cam.mirrorRec") private var mirrorRec = false

    @State private var playing = false
    @State private var counting: Int? = nil
    @State private var showSettings = false
    @State private var showEditor = false
    @State private var handle = PrompterHandle()
    @State private var now = Date()
    @State private var cameraOnLeft = true
    @State private var dragBase: Double? = nil
    private let ticker = Timer.publish(every: 0.5, on: .main, in: .common).autoconnect()

    private var script: Script? { store.script(scriptID) }
    private var options: CameraController.Options {
        .init(want4K: want4K, fps: fps, cinematic: cinematic, hdr: hdr, blur: blur, mirrorRecording: mirrorRec)
    }

    var body: some View {
        GeometryReader { geo in
            let landscape = geo.size.width > geo.size.height
            ZStack {
                Color.black.ignoresSafeArea()
                if showPreview {
                    CameraPreview(camera: camera).ignoresSafeArea()
                }

                textBand(geo: geo, landscape: landscape)

                VStack(spacing: 0) {
                    topBar
                    Spacer()
                    if let w = camera.warning { banner(w, color: .orange) }
                    if let t = camera.toast { banner(t, color: PRA.blue) }
                    if let p = camera.permissionProblem { banner(p, color: PRA.red) }
                    if !landscape { controls(landscape: false) }
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 8)

                if landscape {
                    // Record bar stands up on the side away from the camera (right side when the camera is on the left).
                    HStack(spacing: 0) {
                        if cameraOnLeft { Spacer(minLength: 0) }
                        sideControls
                        if !cameraOnLeft { Spacer(minLength: 0) }
                    }
                    .padding(.top, 56)
                    .padding(.bottom, 8)
                    .padding(.horizontal, 10)
                }

                if let c = counting {
                    Text("\(c)")
                        .font(PRA.label(140))
                        .foregroundStyle(.white)
                        .shadow(color: PRA.blueGlow, radius: 30)
                        .transition(.scale.combined(with: .opacity))
                        .id(c)
                }
            }
            .onAppear { updateCameraSide() }
            .onChange(of: geo.size) { _, _ in updateCameraSide() }
        }
        .statusBarHidden(true)
        .persistentSystemOverlays(.hidden)
        .onAppear {
            UIApplication.shared.isIdleTimerDisabled = true
            camera.start(options)
        }
        .onDisappear {
            UIApplication.shared.isIdleTimerDisabled = false
            camera.stop()
        }
        .onChange(of: options) { _, o in camera.apply(o) }
        .onReceive(ticker) { now = $0 }
        .sheet(isPresented: $showSettings) { settingsSheet }
        .sheet(isPresented: $showEditor) {
            if let s = script { ScriptEditorView(script: s).environmentObject(store) }
        }
    }

    // MARK: text band (sits right under the front camera)

    @ViewBuilder
    private func textBand(geo: GeometryProxy, landscape: Bool) -> some View {
        let text = script.map { [$0.title, $0.body].filter { !$0.isEmpty }.joined(separator: "\n\n") } ?? ""
        let prompter = PrompterText(text: text, fontSize: fontSize, lineSpacing: lineSpacing, speed: speed,
                                    mirrored: mirrorText, readingLine: readingLine, playing: $playing, handle: handle)
        if landscape {
            // Camera is on one short edge: put the words in a column hugging that side.
            let w = geo.size.width * max(0.25, min(0.8, bandLandscape))
            // Keep the words clear of the lens / Dynamic Island on the camera edge.
            let lensGap = max(geo.safeAreaInsets.leading, geo.safeAreaInsets.trailing, 50) + 10
            HStack(spacing: 0) {
                if !cameraOnLeft { Spacer(minLength: 0) }
                ZStack(alignment: .topLeading) {
                    LinearGradient(colors: [.black.opacity(dim), .black.opacity(dim * 0.85)], startPoint: cameraOnLeft ? .leading : .trailing, endPoint: cameraOnLeft ? .trailing : .leading)
                    prompter.padding(.top, 56)
                        .padding(cameraOnLeft ? .leading : .trailing, lensGap)
                    marker.offset(x: cameraOnLeft ? lensGap - 6 : 0, y: 56 + (geo.size.height - 56) * readingLine - 9)
                }
                .frame(width: w + lensGap)
                .overlay(alignment: cameraOnLeft ? .trailing : .leading) {
                    resizeGrip(vertical: true)
                        .highPriorityGesture(DragGesture(minimumDistance: 1)
                            .onChanged { v in
                                if dragBase == nil { dragBase = bandLandscape }
                                let d = Double(v.translation.width / geo.size.width) * (cameraOnLeft ? 1 : -1)
                                bandLandscape = max(0.25, min(0.8, (dragBase ?? bandLandscape) + d))
                            }
                            .onEnded { _ in dragBase = nil })
                }
                if cameraOnLeft { Spacer(minLength: 0) }
            }
            .ignoresSafeArea()
        } else {
            let h = geo.size.height * band
            VStack(spacing: 0) {
                ZStack(alignment: .topLeading) {
                    LinearGradient(colors: [.black.opacity(dim), .black.opacity(dim * 0.9), .black.opacity(0)], startPoint: .top, endPoint: .bottom)
                    prompter.padding(.top, 60)
                    marker.offset(y: 60 + (h - 60) * readingLine - 9)
                }
                .frame(height: h)
                .overlay(alignment: .bottom) {
                    resizeGrip(vertical: false)
                        .highPriorityGesture(DragGesture(minimumDistance: 1)
                            .onChanged { v in
                                if dragBase == nil { dragBase = band }
                                let d = Double(v.translation.height / geo.size.height)
                                band = max(0.2, min(0.9, (dragBase ?? band) + d))
                            }
                            .onEnded { _ in dragBase = nil })
                }
                Spacer(minLength: 0)
            }
            .ignoresSafeArea()
        }
    }

    // Drag this to make the words panel bigger or smaller.
    private func resizeGrip(vertical: Bool) -> some View {
        Capsule()
            .fill(Color.white.opacity(dragBase == nil ? 0.7 : 1))
            .frame(width: vertical ? 5 : 48, height: vertical ? 48 : 5)
            .shadow(color: PRA.blueGlow, radius: dragBase == nil ? 0 : 8)
            .frame(width: vertical ? 36 : 110, height: vertical ? 110 : 36)
            .contentShape(Rectangle())
    }

    private var marker: some View {
        Image(systemName: "arrowtriangle.right.fill")
            .font(.system(size: 14))
            .foregroundStyle(PRA.blue)
            .shadow(color: PRA.blueGlow, radius: 6)
            .padding(.leading, 2)
            .allowsHitTesting(false)
    }

    private func updateCameraSide() {
        let o = (UIApplication.shared.connectedScenes.first as? UIWindowScene)?.interfaceOrientation
        // landscapeRight = top of the phone (camera) on the left
        cameraOnLeft = o != .landscapeLeft
    }

    // MARK: top bar

    private var topBar: some View {
        HStack(spacing: 10) {
            Button { if !camera.isRecording { dismiss() } } label: { CircleIcon(system: "xmark", size: 40) }
                .opacity(camera.isRecording ? 0.3 : 1)
            Spacer()
            if camera.isRecording, let start = camera.recordStart {
                HStack(spacing: 6) {
                    Circle().fill(PRA.red).frame(width: 9, height: 9)
                    Text(timeString(now.timeIntervalSince(start))).font(PRA.label(15)).monospacedDigit()
                }
                .padding(.horizontal, 12).padding(.vertical, 7)
                .background(.black.opacity(0.55)).clipShape(Capsule())
            } else if !camera.formatLabel.isEmpty {
                Text(camera.formatLabel)
                    .font(PRA.label(11)).foregroundStyle(.white)
                    .padding(.horizontal, 11).padding(.vertical, 7)
                    .background(.black.opacity(0.55)).clipShape(Capsule())
                    .overlay(Capsule().stroke(PRA.blue.opacity(0.6)))
            }
            Spacer()
            Button { playing = false; showEditor = true } label: { CircleIcon(system: "pencil", size: 40) }
                .disabled(camera.isRecording).opacity(camera.isRecording ? 0.3 : 1)
            Button { showSettings = true } label: { CircleIcon(system: "slider.horizontal.3", size: 40) }
                .disabled(camera.isRecording).opacity(camera.isRecording ? 0.3 : 1)
        }
        .padding(.top, 6)
        .opacity(0.92)
    }

    // MARK: bottom controls

    private func controls(landscape: Bool) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: "tortoise.fill").foregroundStyle(PRA.dim)
                Slider(value: $speed, in: 5...200).tint(PRA.blue)
                Image(systemName: "hare.fill").foregroundStyle(PRA.dim)
                Text("\(Int(speed))").font(PRA.label(12)).foregroundStyle(.white).frame(width: 34)
            }
            HStack(spacing: 14) {
                Button { fontSize = max(16, fontSize - 2) } label: { CircleIcon(system: "textformat.size.smaller") }
                Button { fontSize = min(90, fontSize + 2) } label: { CircleIcon(system: "textformat.size.larger") }
                Spacer()
                Button { recordTapped() } label: { recordButton }
                Spacer()
                Button { playing = false; handle.restart() } label: { CircleIcon(system: "backward.end.fill") }
                Button { playing.toggle() } label: { CircleIcon(system: playing ? "pause.fill" : "play.fill", tint: PRA.blue) }
            }
        }
        .padding(12)
        .background(.black.opacity(0.5))
        .clipShape(RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.08)))
        .frame(maxWidth: landscape ? 560 : .infinity)
    }

    // Landscape: the record bar as a column on the side.
    private var sideControls: some View {
        HStack(spacing: 10) {
            VStack(spacing: 6) {
                Image(systemName: "hare.fill").foregroundStyle(PRA.dim)
                Slider(value: $speed, in: 5...200).tint(PRA.blue)
                    .frame(width: 150)
                    .rotationEffect(.degrees(-90))
                    .frame(width: 34, height: 150)
                Image(systemName: "tortoise.fill").foregroundStyle(PRA.dim)
                Text("\(Int(speed))").font(PRA.label(11)).foregroundStyle(.white)
            }
            VStack(spacing: 10) {
                Button { playing.toggle() } label: { CircleIcon(system: playing ? "pause.fill" : "play.fill", tint: PRA.blue, size: 40) }
                Button { playing = false; handle.restart() } label: { CircleIcon(system: "backward.end.fill", size: 40) }
                Spacer(minLength: 4)
                Button { recordTapped() } label: { recordButton }
                Spacer(minLength: 4)
                Button { fontSize = min(90, fontSize + 2) } label: { CircleIcon(system: "textformat.size.larger", size: 40) }
                Button { fontSize = max(16, fontSize - 2) } label: { CircleIcon(system: "textformat.size.smaller", size: 40) }
            }
        }
        .padding(10)
        .frame(maxHeight: .infinity)
        .background(.black.opacity(0.5))
        .clipShape(RoundedRectangle(cornerRadius: 22))
        .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.08)))
    }

    private var recordButton: some View {
        ZStack {
            Circle().stroke(Color.white, lineWidth: 4).frame(width: 70, height: 70)
            if camera.isRecording {
                RoundedRectangle(cornerRadius: 6).fill(PRA.red).frame(width: 28, height: 28)
            } else {
                Circle().fill(PRA.red).frame(width: 56, height: 56)
            }
        }
        .shadow(color: camera.isRecording ? PRA.red.opacity(0.6) : .clear, radius: 14)
        .opacity(camera.ready ? 1 : 0.4)
    }

    private func recordTapped() {
        if camera.isRecording {
            camera.stopRecording()
            playing = false
            return
        }
        guard camera.ready, counting == nil else { return }
        playing = false
        if countdown <= 0 { begin(); return }
        counting = countdown
        tick()
    }

    private func tick() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
            guard let c = counting else { return }
            if c <= 1 { withAnimation { counting = nil }; begin() }
            else { withAnimation { counting = c - 1 }; tick() }
        }
    }

    private func begin() {
        camera.startRecording()
        if scrollWithRec { playing = true }
    }

    private func banner(_ text: String, color: Color) -> some View {
        Text(text)
            .font(PRA.font(13))
            .foregroundStyle(.white)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 14).padding(.vertical, 9)
            .background(color.opacity(0.85))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .padding(.bottom, 8)
    }

    private func timeString(_ t: TimeInterval) -> String {
        let s = max(0, Int(t)); return String(format: "%d:%02d", s / 60, s % 60)
    }

    // MARK: settings

    private var settingsSheet: some View {
        NavigationStack {
            Form {
                Section("Camera — front") {
                    Toggle("4K", isOn: $want4K)
                    Picker("Frame rate", selection: $fps) {
                        Text("24").tag(24); Text("25").tag(25); Text("30").tag(30)
                    }
                    Toggle("Cinematic (background blur)", isOn: $cinematic)
                    if cinematic {
                        VStack(alignment: .leading) {
                            Text("Blur strength").font(PRA.font(14))
                            Slider(value: $blur, in: 0...1).tint(PRA.blue)
                        }
                    }
                    Toggle("HDR (Dolby Vision HLG)", isOn: $hdr)
                    Toggle("Mirror the recording", isOn: $mirrorRec)
                    Toggle("Show camera behind words", isOn: $showPreview)
                }
                Section("Words") {
                    labeled("Text size \(Int(fontSize))") { Slider(value: $fontSize, in: 16...90, step: 1) }
                    labeled("Line spacing") { Slider(value: $lineSpacing, in: 0...1) }
                    labeled("Words area size") { Slider(value: $band, in: 0.25...0.9) }
                    labeled("Background darkness") { Slider(value: $dim, in: 0...1) }
                    labeled("Reading line") { Slider(value: $readingLine, in: 0.05...0.6) }
                    Toggle("Mirror words (for a glass rig)", isOn: $mirrorText)
                }
                Section("Recording") {
                    Stepper("Countdown: \(countdown)s", value: $countdown, in: 0...10)
                    Toggle("Start scrolling when recording starts", isOn: $scrollWithRec)
                }
            }
            .tint(PRA.blue)
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { showSettings = false } } }
        }
        .presentationDetents([.medium, .large])
        .preferredColorScheme(.dark)
    }

    private func labeled<C: View>(_ title: String, @ViewBuilder _ c: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(PRA.font(14))
            c().tint(PRA.blue)
        }
    }
}
