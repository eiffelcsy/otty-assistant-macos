// Reading a window's words (D-115): a walk over its Accessibility tree, in reading order. It works over `Node`, so
// `test/walk/main.swift` can run it on made-up trees. A password field is never read, nor is the value of anything beside
// one: its `value` isn't so much as asked for.

import Foundation

protocol Node {
  var role: String { get }
  var subrole: String { get }
  var roleName: String { get }
  /// What it's called: its title, description, placeholder or the label that titles it. Never its value.
  var labels: [String] { get }
  var value: String? { get }
  var url: String? { get }
  var kids: [Self] { get }
}

let inputRoles: Set<String> = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"]
private let secretWords = ["password", "passcode", "secure", "密碼", "密码"]

private func secret(_ s: String) -> Bool {
  let l = s.lowercased()
  return secretWords.contains { l.contains($0) }
}

func isSecure<N: Node>(_ n: N) -> Bool {
  if n.subrole == "AXSecureTextField" || n.role == "AXSecureTextField" || secret(n.roleName) { return true }
  return inputRoles.contains(n.role) && n.labels.contains(where: secret)
}

struct Page {
  var lines: [String] = []
  var url: String?
  /// A password field was on it.
  var secure = false
  var sawWeb = false
  var length = 0
  var text: String { lines.joined(separator: "\n") }
}

struct Walker {
  let until: Date
  var limit = 60_000
  var page = Page()

  var full: Bool { page.length >= limit || Date() >= until }

  private mutating func add(_ line: String?) {
    guard let line = line?.trimmingCharacters(in: .whitespacesAndNewlines), !line.isEmpty, line != page.lines.last else { return }
    let cut = String(line.prefix(limit - page.length))
    if cut.isEmpty { return }
    page.lines.append(cut)
    page.length += cut.count + 1
  }

  /// `muted`: beside a password field, so no value of its own, nor of any field inside it, is read.
  mutating func walk<N: Node>(_ n: N, muted: Bool = false, inside: Bool = false, depth: Int = 0) {
    if full || depth > 80 { return }
    if isSecure(n) {
      page.secure = true
      return
    }
    let role = n.role
    if role == "AXMenuBar" { return }
    let input = inputRoles.contains(role)
    let mute = muted && (!inside || input)
    let kids = n.kids
    let beside = kids.contains(where: isSecure)
    func below(_ walker: inout Walker, _ kid: N) {
      walker.walk(kid, muted: muted || beside, inside: beside ? false : (muted ? true : inside), depth: depth + 1)
    }
    /// Everything under it as one line.
    func flat(_ kid: [N], between: String = " ") -> String {
      var sub = Walker(until: until, limit: limit - page.length)
      for k in kid { below(&sub, k) }
      page.secure = page.secure || sub.page.secure
      return sub.page.lines.joined(separator: between)
    }

    switch role {
    case "AXStaticText":
      add((mute ? nil : n.value) ?? n.labels.first)
      return
    case "AXHeading":
      let words = flat(kids)
      let title = words.isEmpty ? (n.labels.first ?? (mute ? "" : n.value ?? "")) : words
      if !title.isEmpty { add("# " + title) }
      return
    case "AXLink", "AXButton", "AXMenuButton", "AXPopUpButton", "AXCell":
      let words = flat(kids)
      add(words.isEmpty ? n.labels.first : words)
      return
    case "AXRow":
      let cells = kids.map { flat([$0]) }.filter { !$0.isEmpty }
      add(cells.joined(separator: " | "))
      return
    default:
      break
    }
    if role == "AXWebArea" {
      if page.url == nil { page.url = n.url }
      if !kids.isEmpty { page.sawWeb = true }
    }
    if input {
      let value = mute ? nil : n.value
      add([n.labels.first, value].compactMap { $0 }.joined(separator: ": "))
      return
    }
    if role == "AXImage" || role == "AXCheckBox" || role == "AXRadioButton" { add(n.labels.first) }
    for k in kids { below(&self, k) }
  }
}
