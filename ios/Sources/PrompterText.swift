import SwiftUI
import UIKit

/// Smooth, display-link driven scrolling text. Tap = play/pause, drag = move (pauses while your finger is down).
final class PrompterTextView: UIView, UIScrollViewDelegate {
    let scroll = UIScrollView()
    let label = UILabel()

    var speed: CGFloat = 40                 // points per second
    var onTap: (() -> Void)?
    var onReachedEnd: (() -> Void)?
    private(set) var playing = false
    private var link: CADisplayLink?
    private var last: CFTimeInterval = 0
    private var text = ""
    private var fontSize: CGFloat = 34
    private var lineSpacing: CGFloat = 0.25
    private var mirrored = false
    var readingLine: CGFloat = 0.22 { didSet { if oldValue != readingLine { setNeedsLayout() } } }

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .clear
        scroll.backgroundColor = .clear
        scroll.showsVerticalScrollIndicator = false
        scroll.alwaysBounceVertical = true
        scroll.delegate = self
        addSubview(scroll)
        label.numberOfLines = 0
        label.textColor = .white
        scroll.addSubview(label)
        scroll.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
    }
    required init?(coder: NSCoder) { fatalError() }

    @objc private func tapped() { onTap?() }

    func update(text: String, fontSize: CGFloat, lineSpacing: CGFloat, mirrored: Bool) {
        guard text != self.text || fontSize != self.fontSize || lineSpacing != self.lineSpacing || mirrored != self.mirrored else { return }
        // keep the same place in the script when the font changes
        let progress = scroll.contentSize.height > 0 ? scroll.contentOffset.y / max(1, label.frame.height) : 0
        let textChanged = text != self.text
        self.text = text; self.fontSize = fontSize; self.lineSpacing = lineSpacing; self.mirrored = mirrored
        let p = NSMutableParagraphStyle()
        p.lineSpacing = fontSize * lineSpacing
        p.paragraphSpacing = fontSize * 0.6
        label.attributedText = NSAttributedString(string: text, attributes: [
            .font: PRA.uiFont(fontSize, .semibold),
            .foregroundColor: UIColor.white,
            .paragraphStyle: p,
        ])
        label.transform = mirrored ? CGAffineTransform(scaleX: -1, y: 1) : .identity
        layoutText()
        if !textChanged { scroll.contentOffset.y = max(0, min(progress * label.frame.height, maxOffset)) }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        scroll.frame = bounds
        layoutText()
    }

    private var maxOffset: CGFloat { max(0, scroll.contentSize.height - scroll.bounds.height) }

    private func layoutText() {
        guard bounds.width > 0 else { return }
        let inset: CGFloat = 18
        let w = bounds.width - inset * 2
        label.transform = .identity
        let h = label.sizeThatFits(CGSize(width: w, height: .greatestFiniteMagnitude)).height
        let top = bounds.height * readingLine
        label.frame = CGRect(x: inset, y: top, width: w, height: h)
        label.transform = mirrored ? CGAffineTransform(scaleX: -1, y: 1) : .identity
        scroll.contentSize = CGSize(width: bounds.width, height: top + h + bounds.height * (1 - readingLine))
    }

    func setPlaying(_ on: Bool) {
        guard on != playing else { return }
        playing = on
        if on {
            last = 0
            let l = CADisplayLink(target: WeakTarget(self), selector: #selector(WeakTarget.step(_:)))
            l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
            l.add(to: .main, forMode: .common)
            link = l
        } else {
            link?.invalidate(); link = nil
        }
    }

    func restart() { scroll.setContentOffset(.zero, animated: true) }

    func nudge(_ dy: CGFloat) {
        scroll.setContentOffset(CGPoint(x: 0, y: max(0, min(scroll.contentOffset.y + dy, maxOffset))), animated: true)
    }

    fileprivate func step(_ l: CADisplayLink) {
        if last == 0 { last = l.timestamp; return }
        let dt = CGFloat(l.timestamp - last)
        last = l.timestamp
        if scroll.isTracking || scroll.isDecelerating { return }
        var y = scroll.contentOffset.y + speed * dt
        if y >= maxOffset {
            y = maxOffset
            scroll.contentOffset.y = y
            onReachedEnd?()
            return
        }
        scroll.contentOffset.y = y
    }

    deinit { link?.invalidate() }

    private final class WeakTarget: NSObject {
        weak var view: PrompterTextView?
        init(_ v: PrompterTextView) { view = v }
        @objc func step(_ l: CADisplayLink) {
            guard let v = view else { l.invalidate(); return }
            v.step(l)
        }
    }
}

/// Handle so SwiftUI buttons can restart / nudge the text view.
final class PrompterHandle {
    weak var view: PrompterTextView?
    func restart() { view?.restart() }
    func nudge(_ dy: CGFloat) { view?.nudge(dy) }
}

struct PrompterText: UIViewRepresentable {
    let text: String
    let fontSize: CGFloat
    let lineSpacing: CGFloat
    let speed: CGFloat
    let mirrored: Bool
    let readingLine: CGFloat
    @Binding var playing: Bool
    let handle: PrompterHandle

    func makeUIView(context: Context) -> PrompterTextView {
        let v = PrompterTextView()
        handle.view = v
        return v
    }

    func updateUIView(_ v: PrompterTextView, context: Context) {
        handle.view = v
        v.readingLine = readingLine
        v.update(text: text, fontSize: fontSize, lineSpacing: lineSpacing, mirrored: mirrored)
        v.speed = speed
        v.onTap = { playing.toggle() }
        v.onReachedEnd = { if playing { playing = false } }
        v.setPlaying(playing)
    }
}
