import UIKit
import Metal

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Probe", sessionRole: session.role)
        config.delegateClass = Scene.self
        return config
    }
}

final class Scene: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let win = UIWindow(windowScene: scene)
        win.overrideUserInterfaceStyle = .dark
        win.rootViewController = Chart()
        window = win
        win.makeKeyAndVisible()
    }
    func sceneDidBecomeActive(_ scene: UIScene) {
        DispatchQueue.main.asyncAfter(deadline: .now()+1.3) { [weak self] in
            (self?.window?.rootViewController as? Chart)?.report()
        }
    }
}

final class Chart: UIViewController {
    let board = UIView()
    let mode = ProcessInfo.processInfo.arguments.last ?? "bare"
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        view.addSubview(board)
        board.frame.size = CGSize(width: 960, height: 540)
        let url = Bundle.main.url(forResource: "bare", withExtension: "png")!
        let bg = UIImageView(image: UIImage(contentsOfFile: url.path)!)
        bg.contentMode = .scaleToFill
        bg.layer.magnificationFilter = .nearest
        bg.layer.minificationFilter = .nearest
        bg.frame = board.bounds
        board.addSubview(bg)
        guard mode != "bare" else { return }
        let style: UIGlassEffect.Style = mode.hasPrefix("clear") ? .clear : .regular
        let outer = glass(CGRect(x:230,y:76,width:500,height:162),24,style,board)
        _ = glass(CGRect(x:317,y:270,width:326,height:74),22,style,board)
        _ = glass(CGRect(x:80,y:91,width:132,height:65),20,style,board)
        if mode.hasSuffix("-nested") {
            // AppKit's bare NSView in NSGlassEffectView.contentView is unflipped:
            // a 46pt circle 20pt from its bottom is 96pt from this UIKit top.
            _ = glass(CGRect(x:16,y:96,width:46,height:46),23,style,outer.contentView)
            _ = glass(CGRect(x:438,y:96,width:46,height:46),23,style,outer.contentView)
        }
    }

    private func glass(_ rect: CGRect, _ radius: CGFloat, _ style: UIGlassEffect.Style, _ parent: UIView) -> UIVisualEffectView {
        let result = UIVisualEffectView(effect: UIGlassEffect(style: style))
        result.frame = rect
        result.cornerConfiguration = .corners(radius: .fixed(Double(radius)))
        parent.addSubview(result)
        return result
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        board.frame = CGRect(x:floor(view.bounds.midX-480), y:floor(view.bounds.midY-270), width:960,height:540)
    }

    func report() {
        guard let window = view.window, let scene = window.windowScene else { return }
        let rect = board.convert(board.bounds, to: scene.screen.coordinateSpace)
        let scale = scene.screen.scale
        let values: [String:Any] = [
            "mode":mode, "active":scene.activationState == .foregroundActive, "key":window.isKeyWindow,
            "systemVersion":UIDevice.current.systemVersion,"reduceTransparency":UIAccessibility.isReduceTransparencyEnabled,
            "metal":MTLCreateSystemDefaultDevice()?.name ?? "unavailable",
            "screenPoints":[scene.screen.bounds.width,scene.screen.bounds.height],"scale":scale,
            "box":[Int(rect.minX*scale),Int(rect.minY*scale),Int(rect.maxX*scale),Int(rect.maxY*scale)]
        ]
        let url = FileManager.default.urls(for:.documentDirectory, in:.userDomainMask)[0].appendingPathComponent(mode+".json")
        try! JSONSerialization.data(withJSONObject:values,options:[.prettyPrinted,.sortedKeys]).write(to:url,options:.atomic)
    }
}
