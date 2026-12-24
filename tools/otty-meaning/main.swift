// otty-meaning: turns passages into vectors that sit close when they mean the same, on the Mac. JSON lines in on stdin
// ({"id":1,"texts":[…],"lang":"en","download":true}), one JSON line out each ({"id":1,"model":"…","vectors":[base64
// Float32, L2-normalised]}). It stays for a minute after the last line, so the models load once. Text never goes in argv.
import Foundation
import NaturalLanguage

struct Request: Decodable {
  let id: Int
  let texts: [String]
  let lang: String?
  /// Recall is on and the web isn't off, so macOS may fetch the model if it hasn't yet.
  let download: Bool?
}

struct Reply: Encodable {
  let id: Int
  let model: String
  /// Below this, two vectors of this model aren't about the same thing.
  let floor: Double
  let vectors: [String]
}

func pack(_ v: [Double]) -> String {
  let length = max((v.reduce(0) { $0 + $1 * $1 }).squareRoot(), 1e-12)
  let floats = v.map { Float32($0 / length) }
  return floats.withUnsafeBufferPointer { Data(buffer: $0) }.base64EncodedString()
}

/// Everyday sentences about unlike things. Their average is taken off every contextual vector: without that, any two
/// pieces of text score about 0.7, and nothing can be told from anything.
let reference: [String: [String]] = [
  "en": ["The meeting is moved to Thursday afternoon.", "Here is how to reset your password on a Mac.", "My daughter starts primary school in September.", "The recipe needs two eggs and a cup of sugar.", "Our flight lands at Narita at nine.", "You can sum a column with a formula.", "The landlord has not replied about the deposit.", "Water boils at a lower temperature up a mountain.", "I have been learning Spanish for three months.", "The printer says it is out of magenta ink.", "Stretch your calves before running.", "The quarterly report shows revenue up five percent.", "Please find the invoice attached.", "Cats sleep for most of the day.", "To export as PDF, open the File menu.", "The museum is closed on Mondays."],
  "zh": ["會議改到星期四下午。", "這是在 Mac 上重設密碼的方法。", "我女兒九月開始讀小學。", "食譜需要兩隻雞蛋和一杯糖。", "我們的航班九點抵達成田。", "業主還未回覆按金的事。", "我學西班牙文三個月了。", "打印機顯示紅色墨水用完。", "跑步前先拉筋。", "季度報告顯示收入上升百分之五。", "請查收附件中的發票。", "博物館逢星期一休息。"]
]

var means: [String: [Double]] = [:]
var loaded: [String: Any] = [:]
var asked: Set<String> = []

@available(macOS 14.0, *)
func contextual(_ language: NLLanguage, _ download: Bool) -> NLContextualEmbedding? {
  if let m = loaded["c-" + language.rawValue] as? NLContextualEmbedding { return m }
  guard let model = NLContextualEmbedding(language: language) else { return nil }
  if !model.hasAvailableAssets {
    if download && !asked.contains(language.rawValue) {
      asked.insert(language.rawValue)
      model.requestAssets { _, _ in }
    }
    return nil
  }
  guard (try? model.load()) != nil else { return nil }
  loaded["c-" + language.rawValue] = model
  return model
}

/// The mean of the words' vectors.
@available(macOS 14.0, *)
func pooled(_ model: NLContextualEmbedding, _ text: String, _ language: NLLanguage) -> [Double] {
  var sum = [Double](repeating: 0, count: model.dimension)
  var words = 0.0
  if let result = try? model.embeddingResult(for: text, language: language) {
    result.enumerateTokenVectors(in: text.startIndex..<text.endIndex) { vector, _ in
      for i in 0..<min(sum.count, vector.count) { sum[i] += vector[i] }
      words += 1
      return true
    }
  }
  return sum.map { $0 / max(words, 1) }
}

func unit(_ v: [Double]) -> [Double] {
  let length = max((v.reduce(0) { $0 + $1 * $1 }).squareRoot(), 1e-12)
  return v.map { $0 / length }
}

/// Nil when this Mac can't do this language yet.
func embed(_ texts: [String], _ lang: String, _ download: Bool) -> (String, Double, [String])? {
  let language: NLLanguage = lang == "zh" ? .traditionalChinese : .english
  if #available(macOS 14.0, *), let model = contextual(language, download) {
    let mean: [Double] = means[lang] ?? {
      let vectors = (reference[lang] ?? []).map { unit(pooled(model, $0, language)) }
      var sum = [Double](repeating: 0, count: model.dimension)
      for v in vectors { for i in 0..<sum.count { sum[i] += v[i] / Double(vectors.count) } }
      means[lang] = sum
      return sum
    }()
    let vectors = texts.map { text in pack(zip(unit(pooled(model, text, language)), mean).map { $0 - $1 }) }
    // "c1" names the reference sentences: change them, change it, and everything is indexed again.
    return ("contextual:\(model.modelIdentifier):\(model.revision):c1", 0.22, vectors)
  }
  // Older macOS, or before the model arrives: Apple's sentence vectors, which only do English.
  guard language == .english, let sentence = NLEmbedding.sentenceEmbedding(for: .english) else { return nil }
  let vectors = texts.map { pack(sentence.vector(for: $0) ?? [Double](repeating: 0, count: sentence.dimension)) }
  return ("sentence:en:\(sentence.revision)", 0.4, vectors)
}

var last = Date()
let lock = NSLock()
Thread.detachNewThread {
  while true {
    Thread.sleep(forTimeInterval: 5)
    lock.lock()
    let quiet = Date().timeIntervalSince(last)
    lock.unlock()
    if quiet > 60 { exit(0) }
  }
}

while let line = readLine() {
  guard let request = try? JSONDecoder().decode(Request.self, from: Data(line.utf8)) else { continue }
  // Held while working, so a slow first load is never taken for quiet.
  lock.lock()
  autoreleasepool {
    let answer = embed(request.texts, request.lang ?? "en", request.download ?? false)
    let reply = Reply(id: request.id, model: answer?.0 ?? "", floor: answer?.1 ?? 1, vectors: answer?.2 ?? [])
    if let data = try? JSONEncoder().encode(reply), let text = String(data: data, encoding: .utf8) {
      print(text)
      fflush(stdout)
    }
  }
  last = Date()
  lock.unlock()
}
