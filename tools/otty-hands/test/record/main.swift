// The recorder's walker against a fake tree (run by `record.test.ts`). Every attribute read is written down, so the
// test can show a field's value was never asked for.
import Foundation

var reads: [String] = []

final class Fake: ClickNode {
  let attrs: [String: String]
  var kids: [ClickNode] = []
  var parent: ClickNode?
  var titleElement: ClickNode?
  init(_ attrs: [String: String], _ children: [Fake] = [], title: Fake? = nil) {
    self.attrs = attrs
    titleElement = title
    kids = children
    for c in children { c.parent = self }
  }
  func text(_ name: String) -> String? {
    reads.append("\(attrs["AXRole"] ?? "")#\(attrs["id"] ?? "").\(name)")
    return attrs[name]
  }
}

func el(_ role: String, _ more: [String: String] = [:], _ children: [Fake] = [], title: Fake? = nil) -> Fake {
  Fake(more.merging(["AXRole": role]) { a, _ in a }, children, title: title)
}

let typed = "my secret words"
let fieldText = el("AXStaticText", ["id": "typed", "AXValue": typed])
let field = el("AXTextArea", ["id": "f", "AXValue": typed, "AXHelp": typed], [fieldText], title: el("AXStaticText", ["AXValue": "Subject"]))
let secure = el("AXTextField", ["id": "p", "AXSubrole": "AXSecureTextField", "AXValue": typed, "AXTitle": "Password for sam"])
let export = el("AXMenuItem", ["AXTitle": "Export…"])
let bar = el("AXMenuBar", [:], [el("AXMenuBarItem", ["AXTitle": "File"], [el("AXMenu", [:], [export])])])
let lookUp = el("AXMenuItem", ["AXTitle": "Look Up “\(typed)”"])
let context = el("AXMenu", [:], [lookUp])
let cell = el("AXCell", ["id": "c", "AXValue": typed], [el("AXStaticText", ["AXValue": typed])])
let table = el("AXTable", [:], [el("AXRow", [:], [cell])])
let nothing = el("AXStaticText", ["AXValue": typed])
let button = el("AXButton", [:], [el("AXStaticText", ["AXValue": "Save"])])
let sheet = el("AXSheet", ["AXTitle": "Export"], [button])
let popup = el("AXPopUpButton", ["id": "pop", "AXValue": typed, "AXDescription": "Format"])
let sidebar = el("AXOutline", [:], [el("AXRow", [:], [el("AXCell", [:], [el("AXStaticText", ["id": "side", "AXValue": "Downloads"])])])])
let window = el("AXWindow", ["AXTitle": "Untitled"], [field, secure, context, table, nothing, sheet, popup, sidebar])

let cases: [(String, ClickNode)] = [
  ("field", field), ("fieldText", fieldText), ("secure", secure), ("menu", export), ("context", lookUp), ("cell", cell), ("nothing", nothing),
  ("button", button.kids[0]), ("popup", popup), ("sidebar", sidebar.kids[0].kids[0].kids[0]), ("window", window)
]
var out: [String: Any] = [:]
for (name, node) in cases { out[name] = describe(node) ?? NSNull() }
out["reads"] = reads
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out))
