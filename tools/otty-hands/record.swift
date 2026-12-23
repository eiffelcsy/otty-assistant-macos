// Teach Otty a routine (D-123): `otty-hands record` says which control each left click landed on, one JSON line each.
// It listens for left mouse downs and nothing else: no key is ever seen, and no control's value is ever read, so what
// the user types can't get here. A text field is only ever its label's words; a password field not even that.
//
//   otty-hands record '{"skipPid": 1, "skipApps": "1password|…"}'
//   {"state":"watching"}, then {"click":{app,bundle,role,name?,field?,secure?,menu?,in?,at}}, then {"end":"closed"|"limit"|"no-access"}
//   Ends when stdin closes, or after 10 minutes.

import AppKit
import ApplicationServices
import Foundation

/// An element of an app's tree: the real one, or a test's.
protocol ClickNode {
  func text(_ name: String) -> String?
  var parent: ClickNode? { get }
  var titleElement: ClickNode? { get }
  var kids: [ClickNode] { get }
}

private let entryRoles: Set<String> = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"]
private let pressRoles: Set<String> = ["AXButton", "AXPopUpButton", "AXMenuButton", "AXCheckBox", "AXRadioButton", "AXLink", "AXTab", "AXDisclosureTriangle", "AXSwitch", "AXSlider", "AXIncrementor"]
private let rowRoles: Set<String> = ["AXRow", "AXCell"]
/// Containers whose own name says where a control is.
private let placeRoles: Set<String> = ["AXToolbar", "AXTabGroup", "AXGroup", "AXSheet", "AXDialog", "AXWindow"]
private let longest = 80

/// A name the app gave the control: never `AXValue`, which is what's in it.
private func given(_ el: ClickNode) -> String? {
  if let t = el.text("AXTitle") ?? el.text("AXDescription") { return t }
  // The words beside a control that label it, only when they're plain text.
  if let t = el.titleElement, t.text("AXRole") == "AXStaticText" { return t.text("AXValue") ?? t.text("AXTitle") }
  return nil
}

/// The words drawn inside a button, link, tab or sidebar row.
private func inside(_ el: ClickNode) -> String? {
  for c in el.kids.prefix(6) {
    if c.text("AXRole") == "AXStaticText", let v = c.text("AXValue") { return v }
    for g in c.kids.prefix(4) where g.text("AXRole") == "AXStaticText" { if let v = g.text("AXValue") { return v } }
  }
  return nil
}

private func short(_ s: String?) -> String? {
  guard let s = s?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty, s.count <= longest, !s.contains("\n") else { return nil }
  return s
}

/// What a click on `hit` was a click on, or nil: nothing that counts.
func describe(_ hit: ClickNode) -> [String: Any]? {
  var chain: [ClickNode] = [hit]
  while let p = chain.last!.parent, chain.count < 24 { chain.append(p) }
  let roles = chain.map { $0.text("AXRole") ?? "" }

  // Anywhere inside a field is the field: its text may be drawn as elements of its own.
  let secure = chain.contains { $0.text("AXSubrole") == "AXSecureTextField" }
  if let i = chain.indices.first(where: { entryRoles.contains(roles[$0]) || chain[$0].text("AXSubrole") == "AXSecureTextField" }) {
    if secure { return ["role": "AXTextField", "field": true, "secure": true] }
    var out: [String: Any] = ["role": roles[i], "field": true]
    if let n = short(given(chain[i])) { out["name"] = n }
    return out
  }

  if let i = roles.firstIndex(where: { $0 == "AXMenuItem" || $0 == "AXMenuBarItem" }) {
    guard let name = short(given(chain[i])) else { return nil }
    if roles[i...].contains("AXMenuBar") || roles[i...].contains("AXMenuBarItem") {
      let path = chain.indices.reversed().filter { $0 >= i && (roles[$0] == "AXMenuItem" || roles[$0] == "AXMenuBarItem") }.map { short(given(chain[$0])) }
      guard path.allSatisfy({ $0 != nil }) else { return nil }
      return ["role": roles[i], "name": name, "menu": path.map { $0! }]
    }
    // A pop-up button's choices. Any other menu is a right-click's, which can quote the user's own words.
    guard roles[i...].contains(where: { $0 == "AXPopUpButton" || $0 == "AXMenuButton" }) else { return nil }
    return ["role": "AXMenuItem", "name": name]
  }

  // A row counts in a sidebar only: elsewhere rows and cells are the user's own things.
  let outline = roles.contains("AXOutline")
  guard let i = chain.indices.prefix(5).first(where: { pressRoles.contains(roles[$0]) || (outline && rowRoles.contains(roles[$0])) }) else { return nil }
  let el = chain[i]
  let takesWords = !["AXPopUpButton", "AXSlider", "AXIncrementor"].contains(roles[i])
  guard let name = short(given(el) ?? (takesWords ? inside(el) : nil) ?? el.text("AXHelp")) else { return nil }
  var out: [String: Any] = ["role": roles[i], "name": name]
  let places = chain.indices.dropFirst(i + 1).filter { placeRoles.contains(roles[$0]) && roles[$0] != "AXWindow" }.compactMap { short(chain[$0].text("AXTitle") ?? chain[$0].text("AXDescription")) }
  if !places.isEmpty { out["in"] = Array(places.prefix(2)) }
  return out
}

struct ClickedNode: ClickNode {
  let el: AXUIElement
  private func attr(_ name: String) -> AnyObject? {
    var value: AnyObject?
    return AXUIElementCopyAttributeValue(el, name as CFString, &value) == .success ? value : nil
  }
  func text(_ name: String) -> String? {
    guard let s = attr(name) as? String, !s.isEmpty else { return nil }
    return s
  }
  private func node(_ name: String) -> ClickNode? {
    guard let v = attr(name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
    return ClickedNode(el: v as! AXUIElement)
  }
  var parent: ClickNode? { node("AXParent") }
  var titleElement: ClickNode? { node("AXTitleUIElement") }
  var kids: [ClickNode] { ((attr("AXChildren") as? [AXUIElement]) ?? []).map { ClickedNode(el: $0) } }
}

private func line(_ object: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: object) else { return }
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}

private var ownPid: pid_t = 0
private var skipApps: NSRegularExpression?
/// Chromium and Electron apps whose trees have been asked for.
private var woken: Set<pid_t> = []
private var clicks: CFMachPort?

private func clicked(at p: CGPoint) {
  var hit: AXUIElement?
  let system = AXUIElementCreateSystemWide()
  AXUIElementSetMessagingTimeout(system, 0.5)
  guard AXUIElementCopyElementAtPosition(system, Float(p.x), Float(p.y), &hit) == .success, let hit else { return }
  var pid: pid_t = 0
  guard AXUIElementGetPid(hit, &pid) == .success, pid != ownPid, let app = NSRunningApplication(processIdentifier: pid) else { return }
  let name = app.localizedName ?? ""
  let bundle = app.bundleIdentifier ?? ""
  if bundle == "com.apple.dock" { return }
  if let skipApps, [name, bundle].contains(where: { skipApps.firstMatch(in: $0, range: NSRange($0.startIndex..., in: $0)) != nil }) { return }
  if woken.insert(pid).inserted {
    let root = AXUIElementCreateApplication(pid)
    AXUIElementSetAttributeValue(root, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  }
  guard var event = describe(ClickedNode(el: hit)) else { return }
  event["app"] = name
  event["bundle"] = bundle
  event["at"] = Int(Date().timeIntervalSince1970 * 1000)
  line(["click": event])
}

private func end(_ why: String) -> Never {
  line(["end": why])
  exit(0)
}

func recordClicks(_ json: String) -> Never {
  let request = json.data(using: .utf8).flatMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] } ?? [:]
  ownPid = (request["skipPid"] as? NSNumber)?.int32Value ?? 0
  skipApps = (request["skipApps"] as? String).flatMap { try? NSRegularExpression(pattern: $0, options: [.caseInsensitive]) }
  guard AXIsProcessTrusted() else { end("no-access") }
  // Listen only, and only for the left button going down.
  guard let tap = CGEvent.tapCreate(tap: .cgSessionEventTap, place: .headInsertEventTap, options: .listenOnly, eventsOfInterest: CGEventMask(1 << CGEventType.leftMouseDown.rawValue), callback: { _, type, event, _ in
    if type == .leftMouseDown { clicked(at: event.location) }
    // macOS turns a tap off when an app was slow to say what's under the pointer: back on, or every later click is missed.
    if type == .tapDisabledByTimeout, let clicks { CGEvent.tapEnable(tap: clicks, enable: true) }
    return Unmanaged.passUnretained(event)
  }, userInfo: nil) else { end("no-access") }
  clicks = tap
  CFRunLoopAddSource(CFRunLoopGetMain(), CFMachPortCreateRunLoopSource(nil, tap, 0), .commonModes)
  CGEvent.tapEnable(tap: tap, enable: true)
  let input = DispatchSource.makeReadSource(fileDescriptor: 0, queue: .main)
  input.setEventHandler { var byte: UInt8 = 0; if read(0, &byte, 1) <= 0 { end("closed") } }
  input.resume()
  DispatchQueue.main.asyncAfter(deadline: .now() + 600) { end("limit") }
  line(["state": "watching"])
  CFRunLoopRun()
  end("closed")
}
