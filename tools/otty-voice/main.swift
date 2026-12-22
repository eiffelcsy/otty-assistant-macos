// otty-voice: Talk to Otty (D-98). Listens only while the shortcut's keys are held, turns it into words on this Mac,
// prints them once and exits. The sound is never saved and never sent: without the language's on-device model it says
// so instead of falling back to Apple's servers.
//
//   otty-voice '{"locales":["en-SG","en-US"],"keys":["Control","Alt"]}'
//   → {"text":"…"} or {"why":"no-mic" | "no-speech" | "no-language" | "nothing" | "failed"}

import AVFoundation
import CoreGraphics
import Foundation
import Speech

struct Request: Decodable {
  let locales: [String]
  let keys: [String]
}

let MASKS: [String: CGEventFlags] = ["Command": .maskCommand, "Control": .maskControl, "Alt": .maskAlternate, "Shift": .maskShift]
/** Long enough for a paragraph, short enough that a stuck key can't leave the microphone on. */
let MAX_SECONDS = 60.0
/** The end of the last word is still on its way when the keys come up. */
let TAIL_SECONDS = 0.3
let WAIT_SECONDS = 5.0

func finish(_ answer: [String: String]) -> Never {
  if let data = try? JSONSerialization.data(withJSONObject: answer) { FileHandle.standardOutput.write(data) }
  exit(0)
}

guard CommandLine.arguments.count == 2,
      let request = try? JSONDecoder().decode(Request.self, from: Data(CommandLine.arguments[1].utf8))
else { finish(["why": "failed"]) }

let masks = request.keys.compactMap { MASKS[$0] }
guard !masks.isEmpty else { finish(["why": "failed"]) }
func held() -> Bool {
  let flags = CGEventSource.flagsState(.combinedSessionState)
  return masks.allSatisfy { flags.contains($0) }
}

let engine = AVAudioEngine()
let hearing = SFSpeechAudioBufferRecognitionRequest()
hearing.requiresOnDeviceRecognition = true
hearing.shouldReportPartialResults = true
if #available(macOS 13, *) { hearing.addsPunctuation = true }
var words = ""
var task: SFSpeechRecognitionTask?
var recognizer: SFSpeechRecognizer?

func done() -> Never {
  let text = words.trimmingCharacters(in: .whitespacesAndNewlines)
  finish(text.isEmpty ? ["why": "nothing"] : ["text": text])
}

func stop() {
  engine.stop()
  engine.inputNode.removeTap(onBus: 0)
  hearing.endAudio()
  DispatchQueue.main.asyncAfter(deadline: .now() + WAIT_SECONDS) { done() }
}

func listen() {
  // Let go while macOS was asking for permission: there's nothing to hear.
  guard held() else { finish(["why": "nothing"]) }
  recognizer = request.locales.lazy.compactMap { SFSpeechRecognizer(locale: Locale(identifier: $0)) }.first { $0.supportsOnDeviceRecognition }
  guard let recognizer = recognizer else { finish(["why": "no-language"]) }
  let format = engine.inputNode.outputFormat(forBus: 0)
  guard format.channelCount > 0, format.sampleRate > 0 else { finish(["why": "no-mic"]) }
  engine.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in hearing.append(buffer) }
  task = recognizer.recognitionTask(with: hearing) { result, error in
    if let result = result {
      words = result.bestTranscription.formattedString
      if result.isFinal { done() }
    }
    if error != nil { done() }
  }
  do { try engine.start() } catch { finish(["why": "no-mic"]) }
  let started = Date()
  Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { timer in
    guard !held() || Date().timeIntervalSince(started) > MAX_SECONDS else { return }
    timer.invalidate()
    DispatchQueue.main.asyncAfter(deadline: .now() + TAIL_SECONDS) { stop() }
  }
}

SFSpeechRecognizer.requestAuthorization { status in
  DispatchQueue.main.async {
    guard status == .authorized else { finish(["why": "no-speech"]) }
    listen()
  }
}
RunLoop.main.run()
