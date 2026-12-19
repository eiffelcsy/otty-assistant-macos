// otty-pet-sensor: privacy-preserving macOS activity & geometry sensor helper for Otty.
// Communicates via newline-delimited JSON on stdin/stdout. Never reads keystrokes, text values, or file paths.

import AppKit
import ApplicationServices
import CoreGraphics
import Foundation

// MARK: - CLI Args

func parseExcludedPid() -> pid_t {
  let args = CommandLine.arguments
  if let idx = args.firstIndex(of: "--ppid"), idx + 1 < args.count, let parsed = Int32(args[idx + 1]), parsed > 0 {
    return parsed
  }
  return getppid()
}

let excludedPid: pid_t = parseExcludedPid()

// MARK: - Synchronized JSON Lines Stdout

let stdoutQueue = DispatchQueue(label: "otty.pet-sensor.stdout")

func currentTimestampMs() -> Int64 {
  Int64(Date().timeIntervalSince1970 * 1000)
}

func emit(_ payload: [String: Any]) {
  stdoutQueue.sync {
    guard JSONSerialization.isValidJSONObject(payload),
          let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
          var line = String(data: data, encoding: .utf8)
    else { return }
    line.append("\n")
    fputs(line, stdout)
    fflush(stdout)
  }
}

// MARK: - Privacy / Accessibility Helpers

func isSecureElement(_ element: AXUIElement) -> Bool {
  var subroleObj: CFTypeRef?
  if AXUIElementCopyAttributeValue(element, kAXSubroleAttribute as CFString, &subroleObj) == .success,
     let subrole = subroleObj as? String,
     subrole == (kAXSecureTextFieldSubrole as String) || subrole == "AXSecureTextField" {
    return true
  }
  var roleObj: CFTypeRef?
  if AXUIElementCopyAttributeValue(element, kAXRoleAttribute as CFString, &roleObj) == .success,
     let role = roleObj as? String,
     role == "AXSecureTextField" {
    return true
  }
  return false
}

func focusedAXElement() -> AXUIElement? {
  let systemWide = AXUIElementCreateSystemWide()
  var focusedObj: CFTypeRef?
  let err = AXUIElementCopyAttributeValue(systemWide, kAXFocusedUIElementAttribute as CFString, &focusedObj)
  guard err == .success,
        let focused = focusedObj,
        CFGetTypeID(focused) == AXUIElementGetTypeID()
  else { return nil }
  return unsafeBitCast(focused, to: AXUIElement.self)
}

// MARK: - Commands

func handleWindows() {
  guard let rawList = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    emit(["t": "windows", "rects": []])
    return
  }

  var rects: [[String: Any]] = []
  rects.reserveCapacity(30)

  for info in rawList {
    guard let layer = info[kCGWindowLayer as String] as? Int, layer == 0 else { continue }
    guard let ownerPid = info[kCGWindowOwnerPID as String] as? Int32, ownerPid != excludedPid else { continue }
    let alpha = (info[kCGWindowAlpha as String] as? Double) ?? 1.0
    guard alpha > 0 else { continue }
    guard let boundsDict = info[kCGWindowBounds as String] as? [String: Any],
          let rect = CGRect(dictionaryRepresentation: boundsDict as CFDictionary),
          !rect.isNull,
          rect.origin.x.isFinite,
          rect.origin.y.isFinite,
          rect.size.width.isFinite,
          rect.size.height.isFinite,
          rect.size.width >= 200,
          rect.size.height >= 120
    else { continue }

    let owner = (info[kCGWindowOwnerName as String] as? String) ?? ""
    rects.append([
      "x": Double(rect.origin.x),
      "y": Double(rect.origin.y),
      "w": Double(rect.size.width),
      "h": Double(rect.size.height),
      "owner": owner,
      "layer": 0
    ])

    if rects.count >= 30 {
      break
    }
  }

  emit(["t": "windows", "rects": rects])
}

func emitCaretFail() {
  emit(["t": "caret", "ok": false, "x": 0, "y": 0, "h": 0])
}

func handleCaret() {
  guard AXIsProcessTrusted() else {
    emitCaretFail()
    return
  }
  guard let element = focusedAXElement(), !isSecureElement(element) else {
    emitCaretFail()
    return
  }

  var rangeObj: CFTypeRef?
  let rangeErr = AXUIElementCopyAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, &rangeObj)
  guard rangeErr == .success, let rangeVal = rangeObj else {
    emitCaretFail()
    return
  }

  var boundsObj: CFTypeRef?
  let boundsErr = AXUIElementCopyParameterizedAttributeValue(
    element,
    kAXBoundsForRangeParameterizedAttribute as CFString,
    rangeVal,
    &boundsObj
  )
  guard boundsErr == .success,
        let boundsVal = boundsObj,
        CFGetTypeID(boundsVal) == AXValueGetTypeID()
  else {
    emitCaretFail()
    return
  }

  let axVal = unsafeBitCast(boundsVal, to: AXValue.self)
  var rect = CGRect.zero
  guard AXValueGetValue(axVal, .cgRect, &rect),
        rect.origin.x.isFinite,
        rect.origin.y.isFinite,
        rect.size.width.isFinite,
        rect.size.height.isFinite,
        rect.size.height > 0
  else {
    emitCaretFail()
    return
  }

  emit([
    "t": "caret",
    "ok": true,
    "x": Double(rect.origin.x),
    "y": Double(rect.origin.y),
    "h": Double(rect.size.height)
  ])
}

// MARK: - Typing Cadence Monitor (Metadata Only)

final class TypingMonitor {
  private var enabled = false
  private var observer: AXObserver?
  private var observedPid: pid_t = 0
  private var workspaceObserver: NSObjectProtocol?
  private var lastEmitMs: Int64 = 0

  func setEnabled(_ enable: Bool) {
    enabled = enable
    if !enable {
      teardownObserver()
      if let token = workspaceObserver {
        NSWorkspace.shared.notificationCenter.removeObserver(token)
        workspaceObserver = nil
      }
      return
    }

    guard AXIsProcessTrusted() else {
      teardownObserver()
      return
    }

    if workspaceObserver == nil {
      workspaceObserver = NSWorkspace.shared.notificationCenter.addObserver(
        forName: NSWorkspace.didActivateApplicationNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.attachToFrontmostApp()
      }
    }

    attachToFrontmostApp()
  }

  private func teardownObserver() {
    if let obs = observer {
      let source = AXObserverGetRunLoopSource(obs)
      CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .defaultMode)
      if observedPid != 0 {
        let appEl = AXUIElementCreateApplication(observedPid)
        AXObserverRemoveNotification(obs, appEl, kAXValueChangedNotification as CFString)
      }
      observer = nil
      observedPid = 0
    }
  }

  private func attachToFrontmostApp() {
    teardownObserver()
    guard enabled, AXIsProcessTrusted() else { return }
    guard let frontApp = NSWorkspace.shared.frontmostApplication else { return }
    let pid = frontApp.processIdentifier
    guard pid != excludedPid, pid != getpid() else { return }

    var newObserver: AXObserver?
    let createErr = AXObserverCreate(pid, { _, element, _, refcon in
      guard let refcon else { return }
      let monitor = Unmanaged<TypingMonitor>.fromOpaque(refcon).takeUnretainedValue()
      monitor.handleValueChanged(element: element)
    }, &newObserver)

    guard createErr == .success, let obs = newObserver else { return }

    let appElement = AXUIElementCreateApplication(pid)
    let refcon = Unmanaged.passUnretained(self).toOpaque()
    let addErr = AXObserverAddNotification(obs, appElement, kAXValueChangedNotification as CFString, refcon)
    guard addErr == .success || addErr == .notificationAlreadyRegistered else { return }

    CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(obs), .defaultMode)
    observer = obs
    observedPid = pid
  }

  private func handleValueChanged(element: AXUIElement) {
    guard enabled else { return }
    if isSecureElement(element) { return }
    if let focused = focusedAXElement(), isSecureElement(focused) { return }

    let nowMs = currentTimestampMs()
    if nowMs - lastEmitMs < 500 { return }
    lastEmitMs = nowMs

    emit([
      "t": "typing",
      "active": true,
      "ts": nowMs
    ])
  }
}

let typingMonitor = TypingMonitor()

// MARK: - Global Pointer / Click / Drag Monitor

final class PointerMonitor {
  private var monitorToken: Any?
  private var lastPtrMs: Int64 = 0
  private var lastDragMs: Int64 = 0
  private var dragActive = false
  private var dragPasteboardBaseline: Int = NSPasteboard(name: .drag).changeCount

  func start() {
    let mask: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDown, .leftMouseDragged, .leftMouseUp]
    monitorToken = NSEvent.addGlobalMonitorForEvents(matching: mask) { [weak self] event in
      self?.handle(event)
    }
  }

  private func handle(_ event: NSEvent) {
    let loc = NSEvent.mouseLocation
    let primaryH = NSScreen.screens.first?.frame.height ?? 0
    let x = Double(loc.x)
    let y = Double(primaryH - loc.y)
    let nowMs = currentTimestampMs()

    if nowMs - lastPtrMs >= 50 {
      lastPtrMs = nowMs
      emit([
        "t": "ptr",
        "x": x,
        "y": y,
        "buttons": NSEvent.pressedMouseButtons,
        "ts": nowMs
      ])
    }

    switch event.type {
    case .leftMouseDown:
      dragPasteboardBaseline = NSPasteboard(name: .drag).changeCount
      emit([
        "t": "click",
        "x": x,
        "y": y,
        "ts": nowMs
      ])

    case .leftMouseDragged:
      dragActive = true
      if nowMs - lastDragMs >= 100 {
        lastDragMs = nowMs
        let pb = NSPasteboard(name: .drag)
        let isNewDrag = pb.changeCount != dragPasteboardBaseline
        let types = isNewDrag ? pb.types : nil
        let hasFiles = types?.contains(.fileURL) == true
        let hasText = types?.contains(.string) == true
        emit([
          "t": "drag",
          "active": true,
          "hasFiles": hasFiles,
          "hasText": hasText,
          "x": x,
          "y": y,
          "ts": nowMs
        ])
      }

    case .leftMouseUp:
      if dragActive {
        dragActive = false
        emit([
          "t": "drag",
          "active": false,
          "hasFiles": false,
          "hasText": false,
          "x": x,
          "y": y,
          "ts": nowMs
        ])
      }

    default:
      break
    }
  }
}

let pointerMonitor = PointerMonitor()

// MARK: - Shutdown & Stdin Command Loop

func quitCleanly() {
  DispatchQueue.main.async {
    typingMonitor.setEnabled(false)
    exit(0)
  }
  DispatchQueue.global().asyncAfter(deadline: .now() + 0.25) {
    exit(0)
  }
}

func startStdinLoop() {
  DispatchQueue(label: "otty.pet-sensor.stdin").async {
    while let rawLine = readLine(strippingNewline: true) {
      let trimmed = rawLine.trimmingCharacters(in: .whitespacesAndNewlines)
      if trimmed.isEmpty { continue }
      guard let data = trimmed.data(using: .utf8),
            let obj = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any],
            let cmd = obj["cmd"] as? String
      else { continue }

      switch cmd {
      case "windows":
        handleWindows()
      case "caret":
        handleCaret()
      case "typing":
        let enabled = (obj["enabled"] as? Bool) ?? false
        DispatchQueue.main.async {
          typingMonitor.setEnabled(enabled)
        }
      case "quit":
        quitCleanly()
        return
      default:
        break
      }
    }
    // Stdin hit EOF
    quitCleanly()
  }
}

// MARK: - Entry Point

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
pointerMonitor.start()
startStdinLoop()
app.run()
