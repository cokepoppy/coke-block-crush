import AppKit
import CoreGraphics
import Foundation

struct SimulatorWindow {
    let id: CGWindowID
    let pid: pid_t
    let title: String
    let bounds: CGRect
}

func fail(_ message: String) -> Never {
    fputs("\(message)\n", stderr)
    exit(1)
}

func findSimulatorWindow() -> SimulatorWindow {
    guard let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
        fail("Could not inspect on-screen windows.")
    }
    let candidates = windows.compactMap { item -> SimulatorWindow? in
        guard
            (item[kCGWindowOwnerName as String] as? String) == "微信开发者工具",
            let title = item[kCGWindowName as String] as? String,
            title.localizedCaseInsensitiveContains("coke-block-crush"),
            let windowNumber = item[kCGWindowNumber as String] as? NSNumber,
            let pidNumber = item[kCGWindowOwnerPID as String] as? NSNumber,
            let rect = item[kCGWindowBounds as String] as? [String: Any],
            let x = rect["X"] as? NSNumber,
            let y = rect["Y"] as? NSNumber,
            let width = rect["Width"] as? NSNumber,
            let height = rect["Height"] as? NSNumber
        else { return nil }
        return SimulatorWindow(
            id: CGWindowID(windowNumber.uint32Value),
            pid: pid_t(pidNumber.int32Value),
            title: title,
            bounds: CGRect(x: x.doubleValue, y: y.doubleValue, width: width.doubleValue, height: height.doubleValue)
        )
    }
    guard let window = candidates.max(by: { $0.bounds.width * $0.bounds.height < $1.bounds.width * $1.bounds.height }) else {
        fail("Open the coke-block-crush project in WeChat Developer Tools before running this test.")
    }
    return window
}

func postMouseEvent(_ type: CGEventType, at point: CGPoint, source: CGEventSource?) {
    guard let event = CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left) else {
        fail("Could not create a simulator mouse event.")
    }
    event.post(tap: .cghidEventTap)
}

func pointForRatio(_ x: Double, _ y: Double, window: SimulatorWindow) -> CGPoint {
    CGPoint(x: window.bounds.minX + window.bounds.width * x,
            y: window.bounds.minY + window.bounds.height * y)
}

let arguments = Array(CommandLine.arguments.dropFirst())
guard let command = arguments.first else {
    fail("Expected inspect or drag command.")
}
let window = findSimulatorWindow()

switch command {
case "inspect":
    guard arguments.count == 1 else { fail("Usage: inspect") }
    let payload: [String: Any] = [
        "windowId": window.id,
        "windowTitle": window.title,
        "windowBounds": [
            "x": window.bounds.minX,
            "y": window.bounds.minY,
            "width": window.bounds.width,
            "height": window.bounds.height
        ]
    ]
    let data = try! JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
    print(String(data: data, encoding: .utf8)!)

case "click":
    guard arguments.count == 3,
          let xRatio = Double(arguments[1]),
          let yRatio = Double(arguments[2]) else {
        fail("Usage: click <x-ratio> <y-ratio>")
    }
    guard CGPreflightPostEventAccess() else {
        fail("macOS has not granted this terminal permission to synthesize mouse input. Enable Accessibility for the terminal, then rerun.")
    }
    _ = NSRunningApplication(processIdentifier: window.pid)?.activate(options: [])
    Thread.sleep(forTimeInterval: 0.25)
    let source = CGEventSource(stateID: .hidSystemState)
    let point = pointForRatio(xRatio, yRatio, window: window)
    postMouseEvent(.mouseMoved, at: point, source: source)
    Thread.sleep(forTimeInterval: 0.05)
    postMouseEvent(.leftMouseDown, at: point, source: source)
    postMouseEvent(.leftMouseUp, at: point, source: source)

case "drag":
    guard arguments.count == 7,
          let startXRatio = Double(arguments[1]),
          let startYRatio = Double(arguments[2]),
          let endXRatio = Double(arguments[3]),
          let endYRatio = Double(arguments[4]),
          let durationMs = Double(arguments[5]),
          let moveCount = Int(arguments[6]),
          durationMs > 0,
          moveCount > 1 else {
        fail("Usage: drag <start-x-ratio> <start-y-ratio> <end-x-ratio> <end-y-ratio> <duration-ms> <move-count>")
    }
    guard CGPreflightPostEventAccess() else {
        fail("macOS has not granted this terminal permission to synthesize mouse input. Enable Accessibility for the terminal, then rerun.")
    }
    _ = NSRunningApplication(processIdentifier: window.pid)?.activate(options: [])
    Thread.sleep(forTimeInterval: 0.25)
    let source = CGEventSource(stateID: .hidSystemState)
    let start = pointForRatio(startXRatio, startYRatio, window: window)
    let end = pointForRatio(endXRatio, endYRatio, window: window)
    postMouseEvent(.mouseMoved, at: start, source: source)
    Thread.sleep(forTimeInterval: 0.08)
    let startedAt = ProcessInfo.processInfo.systemUptime
    postMouseEvent(.leftMouseDown, at: start, source: source)
    let interval = durationMs / Double(moveCount) / 1000
    var moveIntervals: [Double] = []
    var lastMoveAt = ProcessInfo.processInfo.systemUptime
    for index in 1...moveCount {
        let deadline = startedAt + interval * Double(index)
        let waitTime = deadline - ProcessInfo.processInfo.systemUptime
        if waitTime > 0.006 {
            Thread.sleep(forTimeInterval: waitTime - 0.005)
        }
        while ProcessInfo.processInfo.systemUptime < deadline {
            // Busy-wait only for the final five milliseconds to offset macOS sleep
            // scheduling jitter and keep injected moves near the 60 Hz target.
        }
        let progress = Double(index) / Double(moveCount)
        let point = CGPoint(x: start.x + (end.x - start.x) * progress,
                            y: start.y + (end.y - start.y) * progress)
        postMouseEvent(.leftMouseDragged, at: point, source: source)
        let now = ProcessInfo.processInfo.systemUptime
        moveIntervals.append((now - lastMoveAt) * 1000)
        lastMoveAt = now
    }
    postMouseEvent(.leftMouseUp, at: end, source: source)
    let measuredDurationMs = (ProcessInfo.processInfo.systemUptime - startedAt) * 1000
    moveIntervals.sort()
    let p95Index = min(moveIntervals.count - 1, Int(Double(moveIntervals.count - 1) * 0.95))
    let payload: [String: Any] = [
        "moveCount": moveCount,
        "targetCadenceMs": durationMs / Double(moveCount),
        "requestedDurationMs": durationMs,
        "measuredDurationMs": measuredDurationMs,
        "moveIntervalMs": [
            "p50": moveIntervals[moveIntervals.count / 2],
            "p95": moveIntervals[p95Index],
            "max": moveIntervals.last!
        ]
    ]
    let data = try! JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys])
    print(String(data: data, encoding: .utf8)!)

default:
    fail("Unknown command: \(command)")
}
