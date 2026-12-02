import AppKit
import ScreenCaptureKit
import Metal

// Only this program's own borderless test window is captured. Keeping the
// uncovered exposure gives other renderers a pixel-identical background.
let size = NSSize(width: 960, height: 540)
let out = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
func color(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) -> NSColor {
    NSColor(srgbRed: r, green: g, blue: b, alpha: a)
}
final class Plate: NSView {
    override var isFlipped: Bool { true }
    override func draw(_ dirty: NSRect) {
        NSGradient(colors: [color(0.13,0.07,0.20), color(0.31,0.19,0.39), color(0.53,0.33,0.51)])!.draw(in: bounds, angle: -22)
        func ribbon(_ offset: Double, _ width: Double, _ ink: NSColor) {
            let p = NSBezierPath()
            p.move(to: NSPoint(x: -70, y: 390 + offset))
            p.curve(to: NSPoint(x: 1030, y: -70 + offset),
                    controlPoint1: NSPoint(x: 390, y: 530 + offset), controlPoint2: NSPoint(x: 650, y: 95 + offset))
            p.lineWidth = width; ink.setStroke(); p.stroke()
        }
        ribbon(45, 122, color(0.56,0.40,0.66))
        ribbon(1, 21, color(0.80,0.63,0.72))
        ribbon(-13, 3, color(0.94,0.82,0.82))
        ribbon(119, 8, color(0.26,0.17,0.37))
        let grid = NSBezierPath()
        for x in stride(from: 24, to: 960, by: 40) {
            grid.move(to: NSPoint(x: x, y: 0)); grid.line(to: NSPoint(x: x+88, y: 540))
        }
        for y in stride(from: 16, to: 540, by: 40) {
            grid.move(to: NSPoint(x: 0, y: y)); grid.line(to: NSPoint(x: 960, y: y-18))
        }
        grid.lineWidth = 1.5; color(0.90,0.82,0.96,0.48).setStroke(); grid.stroke()
    }
}

@MainActor
final class ReferenceWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
}

@MainActor
final class Capture: NSObject, NSApplicationDelegate {
    let win = ReferenceWindow(contentRect: NSRect(origin:.zero,size:size), styleMask:.borderless, backing:.buffered, defer:false)
    let base = Plate(frame: NSRect(origin:.zero,size:size))
    var optics = [NSView]()
    func applicationDidFinishLaunching(_ note: Notification) {
        win.appearance = NSAppearance(named:.darkAqua)
        base.wantsLayer = true
        win.contentView = base; win.isOpaque = true; win.hasShadow = false; win.isReleasedWhenClosed = false
        NSApp.activate(ignoringOtherApps:true)
        win.center(); win.makeKeyAndOrderFront(nil)
        print("Metal:", MTLCreateSystemDefaultDevice()?.name ?? "unavailable",
              "reduceTransparency:", NSWorkspace.shared.accessibilityDisplayShouldReduceTransparency,
              "increaseContrast:", NSWorkspace.shared.accessibilityDisplayShouldIncreaseContrast)
        Task { await photograph() }
    }
    func glass(_ rect: NSRect, _ radius: CGFloat, _ style: NSGlassEffectView.Style, parent: NSView) -> NSGlassEffectView {
        let view = NSGlassEffectView(frame:rect)
        view.style = style; view.cornerRadius = radius
        parent.addSubview(view); return view
    }
    func expose(_ name: String) async throws {
        win.displayIfNeeded()
        try await Task.sleep(nanoseconds: 950_000_000)
        let content: SCShareableContent = try await withCheckedThrowingContinuation { continuation in
            SCShareableContent.getCurrentProcessShareableContent { available, error in
                if let available { continuation.resume(returning: available) }
                else { continuation.resume(throwing: error ?? NSError(domain:"Reference window is unavailable",code:2)) }
            }
        }
        guard let window = content.windows.first(where: { $0.windowID == CGWindowID(win.windowNumber) }) else {
            throw NSError(domain:"Reference window is missing",code:1)
        }
        let filter = SCContentFilter(desktopIndependentWindow:window)
        let cfg = SCStreamConfiguration()
        cfg.width = Int(size.width); cfg.height = Int(size.height); cfg.showsCursor = false
        cfg.ignoreShadowsSingleWindow = true
        let image = try await SCScreenshotManager.captureImage(contentFilter:filter, configuration:cfg)
        let bitmap = NSBitmapImageRep(cgImage:image)
        try bitmap.representation(using:.png, properties:[:])!.write(to:out.appendingPathComponent(name+".png"))
        print("Captured",name,image.width,image.height,"key:", win.isKeyWindow, "active:", NSApp.isActive)
    }
    func photograph() async {
        do {
            try await expose("bare")
            for (name, style, appearance) in [
                ("clear",NSGlassEffectView.Style.clear,NSAppearance.Name.darkAqua),("regular",.regular,.darkAqua),
                ("light-clear",.clear,.aqua),("light-regular",.regular,.aqua)
            ] {
                win.appearance = NSAppearance(named:appearance)
                let player = glass(NSRect(x:230,y:76,width:500,height:162),24,style,parent:base)
                let row = glass(NSRect(x:317,y:270,width:326,height:74),22,style,parent:base)
                let chip = glass(NSRect(x:80,y:91,width:132,height:65),20,style,parent:base)
                try await expose(name)
                let content = NSView(frame:player.bounds)
                player.contentView = content
                _ = glass(NSRect(x:16,y:20,width:46,height:46),23,style,parent:content)
                _ = glass(NSRect(x:438,y:20,width:46,height:46),23,style,parent:content)
                try await expose(name+"-nested")
                for view in [row,chip,player] { view.removeFromSuperview() }
            }
            NSApp.terminate(nil)
        } catch { fputs("Capture failed: \(error)\n", stderr); exit(1) }
    }
}
MainActor.assumeIsolated {
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    let recorder = Capture()
    app.delegate = recorder
    withExtendedLifetime(recorder) { app.run() }
}
