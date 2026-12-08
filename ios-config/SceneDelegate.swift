import UIKit
import Capacitor
import WebKit

// Swipe in from the left edge = back (iPhone's equivalent of Android's back
// button). It walks the WebView's history, and chat-header.js's PRABack
// pushes a history entry whenever a thread/popup/lightbox opens -- so the
// swipe closes that instead of doing nothing. With no history it's a no-op.
class PRABridgeViewController: CAPBridgeViewController {
    // A universal link (https://<app host>/go/...) that cold-started the app.
    // Loaded right after Capacitor loads its start page, so it wins.
    var pendingLink: URL?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let url = pendingLink {
            pendingLink = nil
            webView?.load(URLRequest(url: url))
        }
    }

    // The /go/ page on the server sends the app to the right screen.
    func openLink(_ url: URL) {
        if webView == nil { pendingLink = url } else { webView?.load(URLRequest(url: url)) }
    }
}

// Universal links the app accepts: our own host, /go/ paths only
// (ios-config/App.entitlements applinks + /.well-known/apple-app-site-association).
func praAppLink(_ activity: NSUserActivity?) -> URL? {
    guard let a = activity, a.activityType == NSUserActivityTypeBrowsingWeb, let url = a.webpageURL,
          url.host == "app-production-3c6a1.up.railway.app", url.path.hasPrefix("/go/") else { return nil }
    return url
}

// Same as Capacitor's generated SceneDelegate except the root view controller
// is the subclass above. Codemagic's `rm -rf ios && npx cap add ios`
// regenerates this file every build, so it's copied back in from ios-config/.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let root = PRABridgeViewController()
        // Cold start from a universal link: open it once the web view exists.
        if let url = connectionOptions.userActivities.compactMap({ praAppLink($0) }).first {
            root.pendingLink = url
        }
        window?.rootViewController = root
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        // App already running: a tapped /go/ link opens its page right away.
        if let url = praAppLink(userActivity) {
            (window?.rootViewController as? PRABridgeViewController)?.openLink(url)
        }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
