import Foundation

// Chat photo/video chunks sent through an iOS background URLSession
// (upload-queue.js hands each 4 MB chunk over with
// PraSteps.backgroundUploadChunk). iOS itself keeps these uploads going
// while the app is suspended, the phone is locked, or the network switches
// -- the WebView can't, since iOS pauses it seconds after leaving the app.
// The server posts the chat message by itself once the last chunk lands.
final class PraBackgroundUploader: NSObject, URLSessionDataDelegate {
    static let shared = PraBackgroundUploader()
    static let sessionId = "com.pacificrimathleticsapp.app.chat-uploads"

    private let lock = NSLock()
    private var inFlight = Set<String>()       // chunk tags ("uploadId:index")
    private var attempts = [String: Int]()
    private let dir: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        let d = base.appendingPathComponent("chat-upload-chunks", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    lazy var session: URLSession = {
        let c = URLSessionConfiguration.background(withIdentifier: PraBackgroundUploader.sessionId)
        c.isDiscretionary = false
        c.sessionSendsLaunchEvents = true
        c.allowsCellularAccess = true
        c.allowsExpensiveNetworkAccess = true
        c.allowsConstrainedNetworkAccess = true
        return URLSession(configuration: c, delegate: self, delegateQueue: nil)
    }()

    // Re-attach to uploads still running from before the app was relaunched.
    func restore() {
        session.getAllTasks { tasks in
            self.lock.lock()
            for t in tasks { if let tag = t.taskDescription?.components(separatedBy: "|").first { self.inFlight.insert(tag) } }
            self.lock.unlock()
        }
    }

    func enqueue(url: URL, data: Data, tag: String) throws {
        lock.lock()
        if inFlight.contains(tag) { lock.unlock(); return }
        inFlight.insert(tag)
        lock.unlock()
        let safe = tag.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "_", options: .regularExpression)
        let file = dir.appendingPathComponent(safe + ".chunk")
        do { try data.write(to: file, options: .atomic) } catch {
            lock.lock(); inFlight.remove(tag); lock.unlock()
            throw error
        }
        start(url: url, file: file, tag: tag)
    }

    private func start(url: URL, file: URL, tag: String) {
        var req = URLRequest(url: url)
        req.httpMethod = "PUT"
        req.setValue("application/octet-stream", forHTTPHeaderField: "Content-Type")
        let task = session.uploadTask(with: req, fromFile: file)
        task.taskDescription = tag + "|" + file.path
        task.resume()
    }

    private func finish(tag: String, file: URL) {
        try? FileManager.default.removeItem(at: file)
        lock.lock(); inFlight.remove(tag); attempts[tag] = nil; lock.unlock()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let desc = task.taskDescription else { return }
        let parts = desc.components(separatedBy: "|")
        guard parts.count == 2 else { return }
        let tag = parts[0], file = URL(fileURLWithPath: parts[1])
        let status = (task.response as? HTTPURLResponse)?.statusCode ?? 0
        // Done, or the server will never take it (cancelled/expired upload, bad chunk).
        if (error == nil && (200..<300).contains(status)) || status == 400 || status == 404 {
            finish(tag: tag, file: file)
            return
        }
        lock.lock()
        let n = (attempts[tag] ?? 0) + 1
        attempts[tag] = n
        lock.unlock()
        guard n <= 30, let url = task.originalRequest?.url, FileManager.default.fileExists(atPath: file.path) else {
            finish(tag: tag, file: file) // the app re-sends anything still missing when it's next opened
            return
        }
        start(url: url, file: file, tag: tag)
    }

    // Response bodies aren't needed.
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {}

    var backgroundCompletionHandler: (() -> Void)?
    func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
        DispatchQueue.main.async {
            self.backgroundCompletionHandler?()
            self.backgroundCompletionHandler = nil
        }
    }
}
