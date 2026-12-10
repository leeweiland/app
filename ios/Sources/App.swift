import SwiftUI

/// Native shell: only the camera (4K Cinematic front capture), recording and speech live in Swift.
/// Everything on screen is the web app at <server>/app.html, so UI changes ship with a Railway deploy.
@main
struct PRATeleprompterApp: App {
    var body: some Scene {
        WindowGroup {
            ShellView()
                .ignoresSafeArea()
                .statusBarHidden(true)
                .persistentSystemOverlays(.hidden)
                .preferredColorScheme(.dark)
                .onOpenURL { ShellViewController.current?.handle(url: $0) }
        }
    }
}

struct ShellView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> ShellViewController { ShellViewController() }
    func updateUIViewController(_ vc: ShellViewController, context: Context) {}
}
