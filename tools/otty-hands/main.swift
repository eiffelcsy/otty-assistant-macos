// Otty's hands on the Mac (D-94): finds a control by its words in an app's Accessibility tree, or walks a menu path,
// and answers with where it is, as JSON on stdout. `locate` only reads; the one thing it changes is which app is in
// front, so the control it finds is the one the user will see. `press` presses one control, through Accessibility: it
// finds it again first, and refuses unless it's the same app, words and kind of control `locate` found. `watch` waits
// for the user to use the control `locate` found and says only that they did: no words, no value, no keys, no pointer
// path. None of them ever moves the pointer or types.
//
//   otty-hands locate '<json>'
//   otty-hands press '<json>'     the same request, with pid, and was: { name, role }
//   otty-hands watch '<json>'     the same request as press, with its box as was: { x, y, width, height } too
//   otty-hands locate-many '<json>'   targets: [{ label, role?, near? }], with app, pid?, skipPid; one JSON line for each
//                                  one found, { i, found }, within 300 ms in all. It never brings an app forward.
//   A `window` also says `secure: true` when it holds a password field, or when it couldn't all be looked through.
//   otty-hands read '<json>'      { pid?, skipPid, peek? }: the focused window of that app, or of the one in front:
//                                  { app, bundle, title, pid, windowId?, text?, url?, secure? }. `peek` reads no text.
//                                  It brings nothing forward, and never reads a password field (`walk.swift`).
//   json: { label, role?, menu?, near?, app?, pid?, skipPid?, wait?, timeoutMs? }
//   answer: { found: { x, y, width, height, how, name?, role?, pid?, press?, shortcut?, level? } } or { found: null, why, window? }, where
//   `press` says it can be pressed; or, for press, { pressed: true } or { pressed: false, why }; or, for watch,
//   { state: done | moved | gone | away | timeout }
//   `window` is the app's front window ({ id, x, y, width, height }), so main can look for the words in it instead

import AppKit
import ApplicationServices
import Foundation

func emit(_ object: [String: Any]) -> Never {
  let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{\"found\":null,\"why\":\"failed\"}".utf8)
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
  exit(0)
}

let args = CommandLine.arguments
let pressing = args.count > 1 && args[1] == "press"
let many = args.count > 1 && args[1] == "locate-many"
let watching = args.count > 1 && args[1] == "watch"

let reading = args.count > 1 && args[1] == "read"

func fail(_ why: String) -> Never { emit(watching ? ["state": why] : pressing ? ["pressed": false, "why": why] : ["found": NSNull(), "why": why]) }

if args.count > 2 && args[1] == "record" { recordClicks(args[2]) }

guard args.count > 2, pressing || watching || many || reading || args[1] == "locate", let input = args[2].data(using: .utf8),
  let request = (try? JSONSerialization.jsonObject(with: input)) as? [String: Any]
else { fail("failed") }

var label = (request["label"] as? String) ?? ""
var role = request["role"] as? String
let menuPath = (request["menu"] as? [String]) ?? []
var near = request["near"] as? String
let appName = request["app"] as? String
let wantedPid = (request["pid"] as? NSNumber)?.int32Value
let skipPid = (request["skipPid"] as? NSNumber)?.int32Value
let was = request["was"] as? [String: Any]
let waitFrom = (request["wait"] as? NSNumber)?.intValue
let timeout = Double((request["timeoutMs"] as? NSNumber)?.intValue ?? 10_000) / 1000

if !AXIsProcessTrusted() { fail("no-access") }

// MARK: Which app

/// The app owning the frontmost ordinary window, skipping Otty's own.
func frontmostOther() -> NSRunningApplication? {
  let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
  for w in list {
    guard (w[kCGWindowLayer as String] as? Int) == 0, let pid = w[kCGWindowOwnerPID as String] as? Int32, pid != skipPid else { continue }
    if let app = NSRunningApplication(processIdentifier: pid), app.activationPolicy == .regular { return app }
  }
  return nil
}

func pickApp() -> NSRunningApplication? {
  // Only the very app the paw was on: never one picked by name.
  if pressing || watching { return wantedPid.flatMap { $0 == skipPid ? nil : NSRunningApplication(processIdentifier: $0) } }
  if reading { return wantedPid.flatMap { $0 == skipPid ? nil : NSRunningApplication(processIdentifier: $0) } ?? frontmostOther() }
  if let name = appName?.lowercased(), !name.isEmpty {
    let apps = NSWorkspace.shared.runningApplications.filter { $0.activationPolicy == .regular }
    if let app = apps.first(where: { $0.localizedName?.lowercased() == name || $0.bundleIdentifier?.lowercased() == name }) { return app }
  }
  if let pid = wantedPid, pid != skipPid, let app = NSRunningApplication(processIdentifier: pid), !app.isTerminated { return app }
  return frontmostOther()
}

guard let app = pickApp() else { fail("no-app") }
let appPid = app.processIdentifier
if !app.isActive && !watching && !many && !reading {
  app.activate(options: [.activateIgnoringOtherApps])
  // The menu bar and the focused window switch over a moment after activation.
  Thread.sleep(forTimeInterval: 0.25)
}
let root = AXUIElementCreateApplication(app.processIdentifier)

// Browsers and Electron apps keep their trees off until something asks (Chromium and Electron docs). Both answer the
// asking with an error and switch on a second or two later all the same, so go by what the app is, not by the answer.
let chromium: Set<String> = ["com.google.Chrome", "com.google.Chrome.beta", "com.microsoft.edgemac", "com.brave.Browser", "company.thebrowser.Browser", "com.vivaldi.Vivaldi", "com.operasoftware.Opera"]
let browser = app.bundleIdentifier.map(chromium.contains) ?? false
let electron = app.bundleURL.map { FileManager.default.fileExists(atPath: $0.appendingPathComponent("Contents/Frameworks/Electron Framework.framework").path) } ?? false
if browser { AXUIElementSetAttributeValue(root, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue) }
if electron { AXUIElementSetAttributeValue(root, "AXManualAccessibility" as CFString, kCFBooleanTrue) }

// MARK: Reading elements

func attr(_ el: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(el, name as CFString, &value) == .success ? value : nil
}

func string(_ el: AXUIElement, _ name: String) -> String? {
  guard let s = attr(el, name) as? String else { return nil }
  let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
  return t.isEmpty ? nil : t
}

func children(_ el: AXUIElement) -> [AXUIElement] { (attr(el, kAXChildrenAttribute) as? [AXUIElement]) ?? [] }

func frame(_ el: AXUIElement) -> CGRect? {
  guard let p = attr(el, kAXPositionAttribute), let s = attr(el, kAXSizeAttribute) else { return nil }
  var point = CGPoint.zero
  var size = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &size) else { return nil }
  return size.width > 1 && size.height > 1 ? CGRect(origin: point, size: size) : nil
}

/// Screens in Accessibility's space: top-left origin on the primary display, y down.
let screens: [CGRect] = {
  guard let primary = NSScreen.screens.first?.frame else { return [] }
  return NSScreen.screens.map { CGRect(x: $0.frame.minX, y: primary.maxY - $0.frame.maxY, width: $0.frame.width, height: $0.frame.height) }
}()

func onScreen(_ r: CGRect) -> Bool { screens.contains { $0.intersects(r) } }

/// What a control is called: its title, its description, the label that titles it, or the words inside it.
func name(_ el: AXUIElement, _ axRole: String) -> String? {
  if let t = string(el, kAXTitleAttribute) { return t }
  if let d = string(el, kAXDescriptionAttribute) { return d }
  if let titled = attr(el, kAXTitleUIElementAttribute), CFGetTypeID(titled) == AXUIElementGetTypeID() {
    let t = titled as! AXUIElement
    if let v = string(t, kAXValueAttribute) ?? string(t, kAXTitleAttribute) { return v }
  }
  if axRole == "AXStaticText" || axRole == "AXLink" || axRole == "AXTab" { return string(el, kAXValueAttribute) }
  if ["AXButton", "AXRadioButton", "AXCheckBox", "AXRow", "AXCell", "AXMenuButton", "AXPopUpButton"].contains(axRole) {
    for c in children(el).prefix(6) {
      if let v = string(c, kAXValueAttribute) ?? string(c, kAXTitleAttribute) ?? string(c, kAXDescriptionAttribute) { return v }
      for g in children(c).prefix(4) { if let v = string(g, kAXValueAttribute) { return v } }
    }
  }
  return string(el, kAXHelpAttribute)
}

func normal(_ s: String) -> String {
  s.lowercased()
    .replacingOccurrences(of: "…", with: "")
    .replacingOccurrences(of: "...", with: "")
    .components(separatedBy: CharacterSet.alphanumerics.inverted)
    .filter { !$0.isEmpty }
    .joined(separator: " ")
}

var wanted = normal(label)
var wantedWords = Set(wanted.split(separator: " "))

/// 3 the same words, 2 starts with them or holds them, 1 every word somewhere, 0 no match.
func match(_ s: String) -> Int {
  let n = normal(s)
  if n.isEmpty || wanted.isEmpty { return 0 }
  if n == wanted { return 3 }
  if n.hasPrefix(wanted) || (n.contains(wanted) && n.count <= wanted.count * 3) { return 2 }
  if !wantedWords.isEmpty && wantedWords.isSubset(of: Set(n.split(separator: " "))) { return 1 }
  return 0
}

let roles: [String: [String]] = [
  "button": ["AXButton", "AXPopUpButton", "AXMenuButton", "AXDisclosureTriangle", "AXLink"],
  "menu item": ["AXMenuItem", "AXMenuBarItem"],
  "field": ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"],
  "tab": ["AXRadioButton", "AXTab"],
  "checkbox": ["AXCheckBox"],
  "switch": ["AXCheckBox", "AXSwitch"],
  "list row": ["AXRow", "AXCell", "AXOutlineRow", "AXStaticText"],
  "icon": ["AXButton", "AXImage", "AXMenuButton"]
]
/// Things a person can press or type into, preferred over the words beside them.
let controls: Set<String> = ["AXButton", "AXPopUpButton", "AXMenuButton", "AXCheckBox", "AXRadioButton", "AXTextField", "AXTextArea", "AXComboBox", "AXSearchField", "AXMenuItem", "AXMenuBarItem", "AXRow", "AXCell", "AXLink", "AXTab", "AXSlider", "AXDisclosureTriangle", "AXImage"]

// MARK: Menus

func modifiers(_ el: AXUIElement) -> String? {
  guard let char = string(el, "AXMenuItemCmdChar") else { return nil }
  let m = (attr(el, "AXMenuItemCmdModifiers") as? Int) ?? 0
  var keys = ""
  if m & 4 != 0 { keys += "⌃" }
  if m & 2 != 0 { keys += "⌥" }
  if m & 1 != 0 { keys += "⇧" }
  if m & 8 == 0 { keys += "⌘" }
  return keys + char.uppercased()
}

func items(of el: AXUIElement) -> [AXUIElement] {
  // A menu bar item holds an AXMenu, which holds the items.
  children(el).flatMap { c -> [AXUIElement] in (attr(c, kAXRoleAttribute) as? String) == "AXMenu" ? children(c) : [c] }
}

func best(_ list: [AXUIElement], _ words: String) -> AXUIElement? {
  let n = normal(words)
  return list.first { normal(string($0, kAXTitleAttribute) ?? "") == n } ?? list.first { normal(string($0, kAXTitleAttribute) ?? "").hasPrefix(n) && !n.isEmpty }
}

/// The deepest level of the path that's showing now, with its element and the last item's shortcut.
func walkMenu() -> (level: Int, el: AXUIElement, keys: String?)? {
  guard let bar = attr(root, kAXMenuBarAttribute), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return nil }
  var list = children(bar as! AXUIElement)
  var shown: (Int, AXUIElement)? = nil
  var last: AXUIElement? = nil
  var open = true
  for (i, words) in menuPath.enumerated() {
    guard let el = best(list, words) else { break }
    last = el
    if open, frame(el).map(onScreen) == true { shown = (i, el) }
    // The next level shows only while this one is open.
    open = open && (attr(el, kAXSelectedAttribute) as? Bool) == true
    list = items(of: el)
  }
  guard let (level, el) = shown else { return nil }
  // The shortcut of the item the path ends at, readable even while its menu is closed.
  return (level, el, last.flatMap(modifiers))
}

/// Enabled, has a press of its own, and isn't a password field.
func pressable(_ el: AXUIElement) -> Bool {
  var actions: CFArray?
  guard AXUIElementCopyActionNames(el, &actions) == .success, let names = actions as? [String], names.contains(kAXPressAction) else { return false }
  return (attr(el, kAXEnabledAttribute) as? Bool) != false && (attr(el, kAXSubroleAttribute) as? String) != "AXSecureTextField"
}

func press(_ el: AXUIElement) -> Never {
  let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
  guard let was, let n = name(el, role), String(n.prefix(80)) == was["name"] as? String, role == was["role"] as? String else { fail("changed") }
  guard pressable(el) else { fail("cannot") }
  // A press that opens a dialog can hold the answer back until it closes, though it was pressed.
  let result = AXUIElementPerformAction(el, kAXPressAction as CFString)
  if result == .success || result == .cannotComplete { emit(["pressed": true]) }
  fail("cannot")
}

func answer(_ el: AXUIElement, how: String, keys: String? = nil, level: Int? = nil) -> Never {
  guard let r = frame(el) else { fail("not-found") }
  var found: [String: Any] = ["x": r.minX, "y": r.minY, "width": r.width, "height": r.height, "how": how]
  // What the control calls itself, so a warning goes by its own words and not only the ones asked for.
  if let n = name(el, (attr(el, kAXRoleAttribute) as? String) ?? "") { found["name"] = String(n.prefix(80)) }
  found["role"] = attr(el, kAXRoleAttribute) as? String
  found["pid"] = Int(app.processIdentifier)
  if pressable(el) { found["press"] = true }
  if let keys { found["shortcut"] = keys }
  if let level { found["level"] = level }
  emit(["found": found])
}

if !menuPath.isEmpty && !watching {
  let deadline = Date().addingTimeInterval(timeout)
  repeat {
    if let (level, el, keys) = walkMenu() {
      // Waiting: answer once the user has opened (or closed) a level.
      if waitFrom == nil || level != waitFrom! { answer(el, how: "menu", keys: keys, level: level) }
    }
    if waitFrom == nil { break }
    Thread.sleep(forTimeInterval: 0.15)
  } while Date() < deadline
  if waitFrom != nil { fail("timeout") }
  // A path the menu bar doesn't have: fall through and look for the label in the window.
}

// MARK: The window

struct Candidate {
  let el: AXUIElement
  let score: Int
  let depth: Int
}

/// A page's own tree was there to search, so there's nothing left to wait for.
var sawPage = false
/// A password field was seen, or the search ran out of time before it could rule one out.
var sawSecure = false

func search(until: Date? = nil) -> Candidate? {
  var windows: [AXUIElement] = []
  if let w = attr(root, kAXFocusedWindowAttribute), CFGetTypeID(w) == AXUIElementGetTypeID() { windows.append(w as! AXUIElement) }
  windows += ((attr(root, kAXWindowsAttribute) as? [AXUIElement]) ?? []).prefix(3)
  var queue: [(AXUIElement, Int)] = windows.map { ($0, 0) }
  var seen = 0
  var top: Candidate? = nil
  // Web pages nest deeply and can be huge, so time is the limit rather than size.
  let deadline = until ?? Date().addingTimeInterval(2)
  while seen < queue.count && Date() < deadline {
    let (el, depth) = queue[seen]
    seen += 1
    let axRole = (attr(el, kAXRoleAttribute) as? String) ?? ""
    if axRole == "AXWebArea" && !children(el).isEmpty { sawPage = true }
    if (attr(el, kAXSubroleAttribute) as? String) == "AXSecureTextField" { sawSecure = true }
    if let n = name(el, axRole) {
      var score = match(n) * 4
      if score > 0 {
        let subrole = (attr(el, kAXSubroleAttribute) as? String) ?? ""
        if let role, roles[role]?.contains(axRole) == true || roles[role]?.contains(subrole) == true { score += 2 }
        if controls.contains(axRole) { score += 1 }
        if (attr(el, kAXEnabledAttribute) as? Bool) == false { score -= 1 }
        if let near, !near.isEmpty, let parent = attr(el, kAXParentAttribute), CFGetTypeID(parent) == AXUIElementGetTypeID() {
          let around = children(parent as! AXUIElement).compactMap { name($0, (attr($0, kAXRoleAttribute) as? String) ?? "") }.joined(separator: " ")
          if normal(around).contains(normal(near)) { score += 2 }
        }
        if let r = frame(el), onScreen(r), top == nil || score > top!.score || (score == top!.score && depth > top!.depth) {
          top = Candidate(el: el, score: score, depth: depth)
        }
      }
    }
    if depth < 80 { queue += children(el).map { ($0, depth + 1) } }
  }
  if seen < queue.count { sawSecure = true }
  // Only a match on the words counts; role and place just break ties.
  return top.flatMap { $0.score >= 4 ? $0 : nil }
}

// MARK: Reading a window

struct AXNode: Node {
  let el: AXUIElement
  var role: String { (attr(el, kAXRoleAttribute) as? String) ?? "" }
  var subrole: String { (attr(el, kAXSubroleAttribute) as? String) ?? "" }
  var roleName: String { (attr(el, kAXRoleDescriptionAttribute) as? String) ?? "" }
  var labels: [String] {
    var out = [kAXTitleAttribute, kAXDescriptionAttribute, kAXPlaceholderValueAttribute].compactMap { string(el, $0) }
    if let titled = attr(el, kAXTitleUIElementAttribute), CFGetTypeID(titled) == AXUIElementGetTypeID() {
      let t = titled as! AXUIElement
      if let v = string(t, kAXValueAttribute) ?? string(t, kAXTitleAttribute) { out.append(v) }
    }
    return out
  }
  var value: String? { string(el, kAXValueAttribute) }
  var url: String? { (attr(el, "AXURL") as? URL)?.absoluteString }
  var kids: [AXNode] { children(el).map { AXNode(el: $0) } }
}

if reading {
  let focused = attr(root, kAXFocusedWindowAttribute).flatMap { CFGetTypeID($0) == AXUIElementGetTypeID() ? ($0 as! AXUIElement) : nil }
  let window = focused ?? (attr(root, kAXWindowsAttribute) as? [AXUIElement])?.first
  let onNow = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
  let id = onNow.first { ($0[kCGWindowLayer as String] as? Int) == 0 && ($0[kCGWindowOwnerPID as String] as? Int32) == appPid }?[kCGWindowNumber as String] as? Int
  var out: [String: Any] = ["app": app.localizedName ?? "", "bundle": app.bundleIdentifier ?? "", "title": window.flatMap { string($0, kAXTitleAttribute) } ?? "", "pid": Int(appPid)]
  if let id { out["windowId"] = id }
  if (request["peek"] as? Bool) != true, let window {
    let until = Date().addingTimeInterval(3)
    var walker = Walker(until: until)
    walker.walk(AXNode(el: window))
    // A browser's page shows up a moment after its tree is asked for.
    while (browser || electron) && !walker.page.sawWeb && Date().addingTimeInterval(0.3) < until {
      Thread.sleep(forTimeInterval: 0.3)
      walker = Walker(until: until)
      walker.walk(AXNode(el: window))
    }
    out["text"] = walker.page.text
    if let url = walker.page.url { out["url"] = url }
    if walker.page.secure { out["secure"] = true }
  }
  emit(out)
}

// MARK: Watching

func sameControl(_ el: AXUIElement) -> Bool {
  let role = (attr(el, kAXRoleAttribute) as? String) ?? ""
  return name(el, role).map { String($0.prefix(80)) } == was?["name"] as? String && role == was?["role"] as? String
}

/// The user using one control, seen by a click on it, its value changing, or a field being filled in and left. Ends
/// with the first thing that happens. shortcut: a menu item picked with the keyboard isn't seen (macOS doesn't say), so
/// the user ticks that step.
final class Watcher {
  let el: AXUIElement?
  let start: CGRect
  let role: String
  let field: Bool
  /// Its press only opens a list, so only a new value counts.
  let list: Bool
  let value: AnyObject?
  var last: CGRect
  var still = 0
  var missing = 0
  var elsewhere = 0
  var visited = false
  var down = false
  let end: Date

  init(_ el: AXUIElement?, box: CGRect) {
    self.el = el
    start = box
    last = box
    role = (was?["role"] as? String) ?? ""
    field = ["AXTextField", "AXTextArea", "AXSearchField", "AXComboBox"].contains(role)
    list = ["AXPopUpButton", "AXSlider"].contains(role)
    value = el.flatMap { attr($0, kAXValueAttribute) }
    end = Date().addingTimeInterval(timeout)
  }

  func finish(_ state: String) -> Never { emit(["state": state]) }

  /// Where the control is now; a menu's item only while its menu is open.
  func now() -> CGRect? {
    guard let el else { return start }
    if !menuPath.isEmpty { return walkMenu().flatMap { $0.level == menuPath.count - 1 ? frame($0.el) : nil } }
    return frame(el)
  }

  /// Otty's own window is over that spot, so the click was for Otty. The paw's window lets clicks through.
  func onOtty(_ p: CGPoint) -> Bool {
    let list = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
    return list.contains { w in
      guard w[kCGWindowOwnerPID as String] as? Int32 == skipPid, ((w[kCGWindowLayer as String] as? Int) ?? 0) < Int(CGWindowLevelForKey(.screenSaverWindow)),
        let b = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: b) else { return false }
      return r.contains(p)
    }
  }

  func mouse(_ event: NSEvent) {
    guard let p = event.cgEvent?.location, !field, !list else { return }
    let inside = last.insetBy(dx: -2, dy: -2).contains(p)
    if event.type == .leftMouseDown { down = inside && !onOtty(p) } else if down && inside { finish("done") } else { down = false }
  }

  func look() {
    if Date() >= end { finish("timeout") }
    let front = NSWorkspace.shared.frontmostApplication
    elsewhere = front.map { $0.processIdentifier != appPid && $0.processIdentifier != skipPid && $0.activationPolicy == .regular } == true ? elsewhere + 1 : 0
    if elsewhere > 4 { finish("away") }
    if let el {
      if field {
        let here = (attr(el, kAXFocusedAttribute) as? Bool) == true
        let secure = (attr(el, kAXSubroleAttribute) as? String) == "AXSecureTextField"
        if visited && !here && (secure || string(el, kAXValueAttribute) != nil) { finish("done") }
        visited = here
      } else if menuPath.isEmpty, NSEvent.pressedMouseButtons == 0, let before = value, let after = attr(el, kAXValueAttribute), !before.isEqual(after) {
        finish("done")
      }
    }
    guard let r = now() else {
      missing += 1
      if missing > 4 { finish("gone") }
      return
    }
    missing = 0
    still = r == last ? still + 1 : 0
    last = r
    // Scrolled, or its window moved: the paw goes after it once it settles.
    if still > 1 && (abs(r.minX - start.minX) > 3 || abs(r.minY - start.minY) > 3) { finish("moved") }
  }
}

func watch(_ el: AXUIElement?, _ box: CGRect) -> Never {
  let watcher = Watcher(el, box: box)
  let ns = NSApplication.shared
  ns.setActivationPolicy(.prohibited)
  let monitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .leftMouseUp]) { watcher.mouse($0) }
  let timer = Timer(timeInterval: 0.2, repeats: true) { _ in watcher.look() }
  RunLoop.main.add(timer, forMode: .common)
  withExtendedLifetime(monitor) { ns.run() }
  exit(0)
}

if watching {
  guard let was, let x = was["x"] as? Double, let y = was["y"] as? Double, let w = was["width"] as? Double, let h = was["height"] as? Double else { fail("failed") }
  let box = CGRect(x: x, y: y, width: w, height: h)
  // Found by its words in a picture: there's only the place to go by.
  guard was["role"] != nil else { watch(nil, box) }
  guard let el = menuPath.isEmpty ? search()?.el : walkMenu()?.el, sameControl(el) else { fail("gone") }
  watch(el, box)
}

func done(_ el: AXUIElement) -> Never { pressing ? press(el) : answer(el, how: "ax") }

// Several at once, for the numbers on Guide me's controls: what's on screen now, or nothing.
if many {
  let until = Date().addingTimeInterval(0.3)
  for (i, target) in ((request["targets"] as? [[String: Any]]) ?? []).prefix(3).enumerated() {
    if Date() >= until { break }
    label = (target["label"] as? String) ?? ""
    role = target["role"] as? String
    near = target["near"] as? String
    wanted = normal(label)
    wantedWords = Set(wanted.split(separator: " "))
    guard let el = search(until: until)?.el, let r = frame(el) else { continue }
    let line: [String: Any] = ["i": i, "found": ["x": r.minX, "y": r.minY, "width": r.width, "height": r.height, "how": "ax"]]
    if let data = try? JSONSerialization.data(withJSONObject: line) {
      FileHandle.standardOutput.write(data)
      FileHandle.standardOutput.write(Data("\n".utf8))
    }
  }
  exit(0)
}

if let found = search() { done(found.el) }
if browser || electron {
  // Main gives the helper six seconds in all.
  let until = Date().addingTimeInterval(3.5)
  while !sawPage && Date() < until {
    Thread.sleep(forTimeInterval: 0.3)
    if let found = search() { done(found.el) }
  }
}
if pressing { fail("changed") }
var missing: [String: Any] = ["found": NSNull(), "why": "not-found"]
let onNow = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]]) ?? []
if let w = onNow.first(where: { ($0[kCGWindowLayer as String] as? Int) == 0 && ($0[kCGWindowOwnerPID as String] as? Int32) == app.processIdentifier }),
  let id = w[kCGWindowNumber as String] as? Int, let bounds = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: bounds)
{
  missing["window"] = ["id": id, "pid": Int(app.processIdentifier), "x": r.minX, "y": r.minY, "width": r.width, "height": r.height, "secure": sawSecure, "app": app.localizedName ?? "", "bundle": app.bundleIdentifier ?? ""]
}
emit(missing)
