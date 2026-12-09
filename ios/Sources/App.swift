import SwiftUI

@main
struct PRATeleprompterApp: App {
    @StateObject private var store = ScriptStore()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(store)
                .preferredColorScheme(.dark)
                .tint(PRA.blue)
                .onOpenURL { store.handle($0) }
        }
    }
}

struct RootView: View {
    @EnvironmentObject var store: ScriptStore
    @Environment(\.scenePhase) private var phase

    var body: some View {
        ScriptListView()
            .onChange(of: phase) { _, p in if p == .active { Task { await store.sync() } } }
            .task { await store.sync() }
    }
}
