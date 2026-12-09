import SwiftUI

struct ScriptListView: View {
    @EnvironmentObject var store: ScriptStore
    @State private var search = ""
    @State private var prompting: String?
    @State private var editing: Script?
    @State private var showConnect = false

    private var filtered: [Script] {
        let q = search.trimmingCharacters(in: .whitespaces).lowercased()
        return store.scripts.filter { q.isEmpty || $0.title.lowercased().contains(q) || $0.body.lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                PRABackground()
                List {
                    if !store.connected {
                        Button { showConnect = true } label: {
                            HStack(spacing: 12) {
                                Image(systemName: "qrcode.viewfinder").font(.system(size: 26)).foregroundStyle(PRA.blue)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text("Connect to your scripts").font(PRA.font(16, .bold)).foregroundStyle(.white)
                                    Text("Scan the code on the web page").font(PRA.font(13, .regular)).foregroundStyle(PRA.dim)
                                }
                            }
                            .padding(.vertical, 6)
                        }
                        .listRowBackground(PRA.blueDim)
                    }
                    if let e = store.syncError {
                        Text(e).font(PRA.font(13)).foregroundStyle(.orange).listRowBackground(Color.clear)
                    }
                    ForEach(filtered) { s in
                        Button { prompting = s.id } label: { row(s) }
                            .listRowBackground(Color.clear)
                            .listRowSeparatorTint(PRA.border)
                            .swipeActions(edge: .trailing) {
                                Button(role: .destructive) { store.delete(s.id) } label: { Label("Delete", systemImage: "trash") }
                            }
                            .swipeActions(edge: .leading) {
                                Button { editing = s } label: { Label("Edit", systemImage: "pencil") }.tint(PRA.blue)
                            }
                            .contextMenu {
                                Button { prompting = s.id } label: { Label("Prompt & record", systemImage: "video.fill") }
                                Button { editing = s } label: { Label("Edit", systemImage: "pencil") }
                                Button(role: .destructive) { store.delete(s.id) } label: { Label("Delete", systemImage: "trash") }
                            }
                    }
                    if filtered.isEmpty {
                        Text(search.isEmpty ? "No scripts yet. Tap + or paste one on the web page." : "No matches")
                            .font(PRA.font(14)).foregroundStyle(PRA.dim)
                            .frame(maxWidth: .infinity).padding(.top, 40)
                            .listRowBackground(Color.clear)
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
                .searchable(text: $search, prompt: "Search scripts")
                .refreshable { await store.sync() }
            }
            .toolbar {
                ToolbarItem(placement: .principal) {
                    HStack(spacing: 6) {
                        Text("PRA").font(PRA.label(17)).foregroundStyle(.white)
                        Text("TELEPROMPTER").font(PRA.label(17)).foregroundStyle(PRA.blue)
                    }
                    .shadow(color: PRA.blueGlow, radius: 8)
                }
                ToolbarItem(placement: .topBarLeading) {
                    Button { showConnect = true } label: {
                        Image(systemName: store.syncing ? "arrow.triangle.2.circlepath" : (store.connected ? "checkmark.icloud" : "icloud.slash"))
                            .foregroundStyle(store.connected ? PRA.blue : PRA.dim)
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button { editing = Script.new() } label: { Image(systemName: "plus").foregroundStyle(PRA.blue) }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(.black, for: .navigationBar)
            .fullScreenCover(item: Binding(get: { prompting.map { IDBox(id: $0) } }, set: { prompting = $0?.id })) { box in
                PrompterView(scriptID: box.id).environmentObject(store)
            }
            .sheet(item: $editing) { s in ScriptEditorView(script: s).environmentObject(store) }
            .sheet(isPresented: $showConnect) { ConnectView().environmentObject(store) }
        }
    }

    private func row(_ s: Script) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(s.title.isEmpty ? "Untitled" : s.title)
                .font(PRA.font(17, .bold)).foregroundStyle(.white).lineLimit(1)
            Text(s.body.replacingOccurrences(of: "\n", with: " "))
                .font(PRA.font(13, .regular)).foregroundStyle(PRA.dim).lineLimit(2)
            HStack(spacing: 6) {
                Text("\(s.words) WORDS · \(s.readTime)")
                if s.dirty == true && store.connected { Text("· NOT SYNCED").foregroundStyle(.orange) }
            }
            .font(PRA.label(10)).foregroundStyle(PRA.dim)
        }
        .padding(.vertical, 6)
    }
}

struct IDBox: Identifiable { let id: String }

struct ScriptEditorView: View {
    @EnvironmentObject var store: ScriptStore
    @Environment(\.dismiss) private var dismiss
    @State var script: Script
    init(script: Script) { _script = State(initialValue: script) }
    @State private var saveTask: Task<Void, Never>?
    @FocusState private var bodyFocused: Bool

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                TextField("Title", text: $script.title)
                    .font(PRA.font(24, .bold))
                    .padding(.horizontal, 18).padding(.vertical, 12)
                Rectangle().fill(PRA.border).frame(height: 1)
                TextEditor(text: $script.body)
                    .font(PRA.font(19))
                    .scrollContentBackground(.hidden)
                    .padding(.horizontal, 12)
                    .focused($bodyFocused)
                HStack {
                    Text("\(script.words) WORDS · ~\(script.readTime)")
                    Spacer()
                }
                .font(PRA.label(11)).foregroundStyle(PRA.dim)
                .padding(.horizontal, 18).padding(.vertical, 10)
            }
            .background(Color.black)
            .onChange(of: script.title) { _, _ in queueSave() }
            .onChange(of: script.body) { _, _ in queueSave() }
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { saveNow(); dismiss() } }
            }
            .navigationBarTitleDisplayMode(.inline)
            .onDisappear { saveNow() }
            .onAppear { if script.body.isEmpty && !script.title.isEmpty { bodyFocused = true } }
        }
        .tint(PRA.blue)
        .preferredColorScheme(.dark)
    }

    private func queueSave() {
        saveTask?.cancel()
        saveTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 700_000_000)
            if !Task.isCancelled { saveNow() }
        }
    }

    private func saveNow() {
        saveTask?.cancel()
        let existing = store.script(script.id)
        let unchanged = existing.map { $0.title == script.title && $0.body == script.body } ?? (script.title.isEmpty && script.body.isEmpty)
        if !unchanged { store.save(script) }
    }
}

struct ConnectView: View {
    @EnvironmentObject var store: ScriptStore
    @Environment(\.dismiss) private var dismiss
    @State private var link = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if store.connected {
                        Label("Connected", systemImage: "checkmark.circle.fill").foregroundStyle(PRA.blue)
                        if let d = store.lastSync { Text("Last sync \(d.formatted(date: .omitted, time: .shortened))").foregroundStyle(PRA.dim) }
                        if let e = store.syncError { Text(e).foregroundStyle(.orange) }
                        Button("Sync now") { Task { await store.sync() } }
                    } else {
                        Text("On your computer open the PRA Teleprompter web page, click Connect iPhone, and scan the code with your iPhone camera.")
                            .font(PRA.font(14))
                    }
                }
                Section("Or paste the connect link") {
                    TextField("prateleprompter://connect?…", text: $link)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    Button("Connect") {
                        if let u = URL(string: link.trimmingCharacters(in: .whitespacesAndNewlines)) { store.handle(u); link = "" }
                    }
                    .disabled(link.isEmpty)
                }
                Section("Server") {
                    Text(store.serverURL).font(.footnote).foregroundStyle(PRA.dim)
                    if store.connected { Button("Disconnect", role: .destructive) { store.disconnect() } }
                }
            }
            .navigationTitle("Sync")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .tint(PRA.blue)
        .preferredColorScheme(.dark)
    }
}
