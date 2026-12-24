// The window walk on made-up trees. Built and run by `src/core/__tests__/windowWalker.test.ts`, on a Mac.

import Foundation

final class Asked { var values: [String] = [] }

struct Fake: Node {
  var role: String
  var subrole = ""
  var roleName = ""
  var labels: [String] = []
  var held: String? = nil
  var url: String? = nil
  var kids: [Fake] = []
  var asked: Asked
  var value: String? {
    if let held { asked.values.append(held) }
    return held
  }
}

let asked = Asked()
func node(_ role: String, _ labels: [String] = [], value: String? = nil, subrole: String = "", kids: [Fake] = []) -> Fake {
  Fake(role: role, subrole: subrole, labels: labels, held: value, kids: kids, asked: asked)
}
func words(_ s: String) -> Fake { node("AXStaticText", value: s) }

let tree = node("AXWindow", kids: [
  node("AXHeading", kids: [words("Sign in")]),
  node("AXGroup", kids: [
    node("AXTextField", ["Email"], value: "me@example.com"),
    node("AXTextField", ["Password"], value: "hunter2", subrole: "AXSecureTextField", kids: [words("inside-secret")]),
    node("AXTextField", ["Again"], value: "shown-beside"),
    words("loose-beside"),
    node("AXGroup", kids: [node("AXTextField", ["Deep"], value: "deep-field"), words("Remember me")]),
  ]),
  node("AXGroup", kids: [node("AXTextField", ["Your password"], value: "plain-shown")]),
  node("AXGroup", kids: [
    node("AXRow", kids: [node("AXCell", kids: [words("Tea")]), node("AXCell", kids: [words("$3")])]),
    node("AXLink", kids: [words("Forgot password?")]),
    words("After the link"),
  ]),
])

var walker = Walker(until: Date().addingTimeInterval(3))
walker.walk(tree)
let text = walker.page.text

func check(_ ok: Bool, _ what: String) {
  if !ok {
    FileHandle.standardError.write(Data("failed: \(what)\n\(text)\nasked: \(asked.values)\n".utf8))
    exit(1)
  }
}
for secret in ["hunter2", "inside-secret", "shown-beside", "loose-beside", "deep-field", "plain-shown"] {
  check(!text.contains(secret), "\(secret) is in the text")
  check(!asked.values.contains(secret), "\(secret) was asked for")
}
check(walker.page.secure, "a password field is noted")
check(text.contains("# Sign in"), "heading")
check(text.contains("Remember me"), "words under a neighbour's group")
check(text.contains("Tea | $3"), "table row")
check(text.contains("Forgot password?\nAfter the link"), "a link about passwords hides nothing")

var short = Walker(until: Date().addingTimeInterval(3), limit: 10)
short.walk(tree)
check(short.page.text.count <= 10, "cut at the limit")
