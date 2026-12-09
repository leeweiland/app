import Foundation
import SwiftUI

struct Script: Codable, Identifiable, Equatable {
    var id: String
    var title: String
    var body: String
    var createdAt: Double
    var updatedAt: Double
    var deleted: Bool = false
    /// Local only: changed on this phone and not yet on the server.
    var dirty: Bool? = nil

    var words: Int { body.split(whereSeparator: { $0 == " " || $0 == "\n" || $0 == "\t" }).count }
    var readTime: String {
        let s = Int((Double(words) / 140.0 * 60).rounded())
        return s < 60 ? "\(s)s" : "\(s / 60)m \(String(format: "%02d", s % 60))s"
    }
    static func new() -> Script {
        let now = Date().timeIntervalSince1970 * 1000
        return Script(id: UUID().uuidString, title: "", body: "", createdAt: now, updatedAt: now, dirty: true)
    }
}

/// Scripts saved on the phone (works offline) and synced with the PRA Teleprompter server.
@MainActor
final class ScriptStore: ObservableObject {
    static let defaultServer = "https://pra-teleprompter-production.up.railway.app"

    @Published private(set) var all: [Script] = []
    @Published var syncing = false
    @Published var syncError: String?
    @Published var lastSync: Date?

    @Published var serverURL: String = UserDefaults.standard.string(forKey: "serverURL") ?? ScriptStore.defaultServer {
        didSet { UserDefaults.standard.set(serverURL, forKey: "serverURL") }
    }
    @Published var accessKey: String = UserDefaults.standard.string(forKey: "accessKey") ?? "" {
        didSet { UserDefaults.standard.set(accessKey, forKey: "accessKey") }
    }

    var connected: Bool { !accessKey.isEmpty }
    var scripts: [Script] { all.filter { !$0.deleted }.sorted { $0.updatedAt > $1.updatedAt } }

    private let fileURL: URL = {
        let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        return dir.appendingPathComponent("scripts.json")
    }()
    private var pushTask: Task<Void, Never>?

    init() {
        if let data = try? Data(contentsOf: fileURL), let list = try? JSONDecoder().decode([Script].self, from: data) {
            all = list
        }
        if all.isEmpty && accessKey.isEmpty {
            let now = Date().timeIntervalSince1970 * 1000
            all = [Script(id: UUID().uuidString, title: "Welcome to PRA Teleprompter",
                          body: "Paste your scripts on the web page and they show up here.\n\nTap a script to open the prompter. The words scroll right under the front camera so your eyes stay on the lens.\n\nTap the words to pause. Drag them to jump around. Hit the red button to record in 4K Cinematic.",
                          createdAt: now, updatedAt: now, dirty: false)]
        }
    }

    func script(_ id: String) -> Script? { all.first { $0.id == id } }

    private func persist() {
        if let data = try? JSONEncoder().encode(all) { try? data.write(to: fileURL, options: .atomic) }
    }

    // MARK: local edits

    func save(_ s: Script) {
        var s = s
        s.updatedAt = Date().timeIntervalSince1970 * 1000
        s.dirty = true
        if let i = all.firstIndex(where: { $0.id == s.id }) { all[i] = s } else { all.append(s) }
        persist()
        schedulePush()
    }

    func delete(_ id: String) {
        guard let i = all.firstIndex(where: { $0.id == id }) else { return }
        all[i].deleted = true
        all[i].dirty = true
        all[i].updatedAt = Date().timeIntervalSince1970 * 1000
        persist()
        schedulePush()
    }

    private func schedulePush() {
        pushTask?.cancel()
        pushTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 800_000_000)
            if Task.isCancelled { return }
            await self?.sync()
        }
    }

    // MARK: pairing

    /// prateleprompter://connect?k=<key>&u=<server>
    func handle(_ url: URL) {
        guard url.scheme == "prateleprompter",
              let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return }
        let items = comps.queryItems ?? []
        if let k = items.first(where: { $0.name == "k" })?.value, !k.isEmpty { accessKey = k }
        if let u = items.first(where: { $0.name == "u" })?.value, u.hasPrefix("https://") { serverURL = u }
        // The welcome script was only a placeholder.
        all.removeAll { $0.dirty == false && $0.title == "Welcome to PRA Teleprompter" }
        persist()
        Task { await sync() }
    }

    func disconnect() { accessKey = ""; syncError = nil }

    // MARK: sync

    private struct ListResponse: Decodable { let scripts: [Script] }
    private struct PutResponse: Decodable { let script: Script }

    private func request(_ path: String, method: String = "GET", body: Data? = nil) async throws -> Data {
        guard let url = URL(string: serverURL + path) else { throw URLError(.badURL) }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 20
        req.setValue("Bearer \(accessKey)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code == 401 { throw NSError(domain: "PRA", code: 401, userInfo: [NSLocalizedDescriptionKey: "Access key rejected — reconnect from the web page"]) }
        guard (200..<300).contains(code) else { throw NSError(domain: "PRA", code: code, userInfo: [NSLocalizedDescriptionKey: "Server error \(code)"]) }
        return data
    }

    func sync() async {
        guard connected, !syncing else { return }
        syncing = true
        defer { syncing = false }
        do {
            // 1. push everything changed on this phone
            for s in all where s.dirty == true {
                if s.deleted {
                    _ = try await request("/api/scripts/\(s.id)", method: "DELETE")
                    if let i = all.firstIndex(where: { $0.id == s.id }) { all[i].dirty = false }
                } else {
                    var out = s; out.dirty = nil
                    let data = try await request("/api/scripts/\(s.id)", method: "PUT", body: try JSONEncoder().encode(out))
                    let saved = try JSONDecoder().decode(PutResponse.self, from: data).script
                    if let i = all.firstIndex(where: { $0.id == s.id }) {
                        // Only clear dirty if nothing changed locally while the request was in flight.
                        if all[i].updatedAt <= s.updatedAt { all[i] = saved; all[i].dirty = false }
                    }
                }
            }
            // 2. pull the server copy
            let data = try await request("/api/scripts")
            let remote = try JSONDecoder().decode(ListResponse.self, from: data).scripts
            for r in remote {
                if let i = all.firstIndex(where: { $0.id == r.id }) {
                    if all[i].dirty != true && r.updatedAt >= all[i].updatedAt { all[i] = r; all[i].dirty = false }
                } else if !r.deleted {
                    var n = r; n.dirty = false; all.append(n)
                }
            }
            // drop synced tombstones
            all.removeAll { $0.deleted && $0.dirty != true }
            // The server never forgets a script (deletes leave tombstones), so a script this phone
            // has that the server doesn't was lost on the server: send it back up.
            let remoteIDs = Set(remote.map { $0.id })
            var lostOnServer = false
            for i in all.indices where all[i].dirty != true && !remoteIDs.contains(all[i].id)
                && all[i].title != "Welcome to PRA Teleprompter" {
                all[i].dirty = true
                lostOnServer = true
            }
            if lostOnServer { schedulePush() }
            persist()
            syncError = nil
            lastSync = Date()
        } catch {
            persist()
            syncError = error.localizedDescription
        }
    }
}
