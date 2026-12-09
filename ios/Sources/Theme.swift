import SwiftUI

/// PRA design system: black + white + #009bff, Poppins (Century Gothic stand-in) + Aldrich labels.
enum PRA {
    static let blue = Color(red: 0, green: 155 / 255, blue: 1)
    static let blueGlow = Color(red: 0, green: 155 / 255, blue: 1).opacity(0.55)
    static let blueDim = Color(red: 0, green: 155 / 255, blue: 1).opacity(0.14)
    static let panel = Color(red: 16 / 255, green: 16 / 255, blue: 20 / 255)
    static let panel2 = Color(red: 22 / 255, green: 22 / 255, blue: 28 / 255)
    static let border = Color(red: 38 / 255, green: 38 / 255, blue: 46 / 255)
    static let dim = Color(red: 154 / 255, green: 154 / 255, blue: 165 / 255)
    static let red = Color(red: 1, green: 59 / 255, blue: 74 / 255)

    static func font(_ size: CGFloat, _ weight: Weight = .semibold) -> Font {
        .custom(weight.name, size: size)
    }
    static func label(_ size: CGFloat) -> Font { .custom("Aldrich-Regular", size: size) }

    static func uiFont(_ size: CGFloat, _ weight: Weight = .semibold) -> UIFont {
        UIFont(name: weight.name, size: size) ?? .systemFont(ofSize: size, weight: .semibold)
    }

    enum Weight {
        case regular, semibold, bold
        var name: String {
            switch self {
            case .regular: return "Poppins-Regular"
            case .semibold: return "Poppins-SemiBold"
            case .bold: return "Poppins-Bold"
            }
        }
    }
}

/// Glowing animated background used behind every screen.
struct PRABackground: View {
    @State private var drift = false
    var body: some View {
        ZStack {
            Color.black
            Circle().fill(PRA.blue).frame(width: 420, height: 420).blur(radius: 110).opacity(0.28)
                .offset(x: drift ? -90 : -150, y: drift ? -300 : -360)
            Circle().fill(PRA.blue).frame(width: 340, height: 340).blur(radius: 110).opacity(0.18)
                .offset(x: drift ? 160 : 120, y: drift ? 360 : 300)
        }
        .ignoresSafeArea()
        .onAppear { withAnimation(.easeInOut(duration: 18).repeatForever(autoreverses: true)) { drift = true } }
    }
}

struct PRAButtonStyle: ButtonStyle {
    var primary = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(PRA.label(13))
            .textCase(.uppercase)
            .padding(.horizontal, 16).padding(.vertical, 11)
            .background(primary ? PRA.blue : PRA.panel2)
            .foregroundStyle(.white)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(primary ? PRA.blue : PRA.border))
            .shadow(color: primary ? PRA.blueGlow : .clear, radius: 12)
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

/// Round translucent icon button used over the camera.
struct CircleIcon: View {
    let system: String
    var tint: Color = .white
    var size: CGFloat = 44
    var body: some View {
        Image(systemName: system)
            .font(.system(size: size * 0.4, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(.black.opacity(0.45))
            .clipShape(Circle())
            .overlay(Circle().stroke(Color.white.opacity(0.12)))
    }
}
