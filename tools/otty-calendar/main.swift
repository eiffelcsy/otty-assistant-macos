// Otty's calendar helper (D-54, D-107): Apple Calendar and Reminders through EventKit, as JSON on stdout. A change takes
// one JSON argument, is only ever asked for after the user's card, and never adds a guest.

import EventKit
import Foundation

/// Stops a runaway calendar from making a huge answer.
let maxItems = 500

func emit(_ object: [String: Any], _ status: Int32 = 0) -> Never {
  let data = (try? JSONSerialization.data(withJSONObject: object)) ?? Data("{\"error\":\"output\"}".utf8)
  FileHandle.standardOutput.write(data)
  FileHandle.standardOutput.write(Data("\n".utf8))
  exit(status)
}

let store = EKEventStore()

/// Asks for access and waits for the answer, so the caller gets one JSON line.
func request(_ ask: (@escaping (Bool, Error?) -> Void) -> Void, timeout: Double) -> Bool {
  let done = DispatchSemaphore(value: 0)
  var granted = false
  ask { ok, _ in
    granted = ok
    done.signal()
  }
  _ = done.wait(timeout: .now() + timeout)
  return granted
}

func eventAccess() -> Bool {
  let status = EKEventStore.authorizationStatus(for: .event)
  if #available(macOS 14.0, *) {
    return status == .fullAccess
  }
  return status == .authorized
}

func reminderAccess() -> Bool {
  let status = EKEventStore.authorizationStatus(for: .reminder)
  if #available(macOS 14.0, *) {
    return status == .fullAccess
  }
  return status == .authorized
}

let isoWithFraction: ISO8601DateFormatter = {
  let f = ISO8601DateFormatter()
  f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
  return f
}()

let isoPlain = ISO8601DateFormatter()

func parseDate(_ text: String) -> Date? {
  isoWithFraction.date(from: text) ?? isoPlain.date(from: text)
}

/// Every time of a repeating event shares one identifier, so the start says which.
func key(_ event: EKEvent) -> String {
  "\(event.eventIdentifier ?? "")|\(isoPlain.string(from: event.startDate))"
}

func find(_ id: String) -> EKEvent? {
  let parts = id.split(separator: "|", maxSplits: 1).map(String.init)
  guard parts.count == 2, let start = parseDate(parts[1]) else { return nil }
  let near = store.predicateForEvents(withStart: start.addingTimeInterval(-86400), end: start.addingTimeInterval(86400), calendars: nil)
  return store.events(matching: near).first { $0.eventIdentifier == parts[0] && abs($0.startDate.timeIntervalSince(start)) < 1 }
}

func stamp(_ event: EKEvent) -> String {
  isoWithFraction.string(from: event.lastModifiedDate ?? event.creationDate ?? Date(timeIntervalSince1970: 0))
}

func input() -> [String: Any] {
  guard CommandLine.arguments.count == 3,
    let object = try? JSONSerialization.jsonObject(with: Data(CommandLine.arguments[2].utf8)) as? [String: Any]
  else { emit(["error": "usage"], 64) }
  return object
}

func text(_ from: [String: Any], _ key: String) -> String { from[key] as? String ?? "" }

func date(_ from: [String: Any], _ key: String) -> Date {
  guard let value = parseDate(text(from, key)) else { emit(["error": "usage"], 64) }
  return value
}

func saved(_ work: () throws -> Void) {
  do { try work() } catch { emit(["error": "failed"]) }
}

func reminderNamed(_ id: String) -> EKReminder {
  guard reminderAccess() else { emit(["error": "denied"], 2) }
  guard let reminder = store.calendarItem(withIdentifier: id) as? EKReminder else { emit(["error": "gone"]) }
  return reminder
}

let arguments = CommandLine.arguments
let command = arguments.count > 1 ? arguments[1] : ""

switch command {
case "access":
  var calendar = false
  var reminders = false
  if #available(macOS 14.0, *) {
    calendar = request({ store.requestFullAccessToEvents(completion: $0) }, timeout: 60)
    reminders = request({ store.requestFullAccessToReminders(completion: $0) }, timeout: 60)
  } else {
    calendar = request({ store.requestAccess(to: .event, completion: $0) }, timeout: 60)
    reminders = request({ store.requestAccess(to: .reminder, completion: $0) }, timeout: 60)
  }
  emit(["calendar": calendar ? "granted" : "denied", "reminders": reminders ? "granted" : "denied"])

case "events":
  guard arguments.count == 4 else { emit(["error": "usage"], 64) }
  guard eventAccess() else { emit(["error": "denied"], 2) }
  guard let from = parseDate(arguments[2]), let to = parseDate(arguments[3]) else { emit(["error": "usage"], 64) }
  let predicate = store.predicateForEvents(withStart: from, end: to, calendars: nil)
  let events = store.events(matching: predicate).prefix(maxItems).map { event -> [String: Any] in
    var item: [String: Any] = [
      "title": event.title ?? "",
      "start": isoPlain.string(from: event.startDate),
      "end": isoPlain.string(from: event.endDate),
      "allDay": event.isAllDay,
      "calendar": event.calendar?.title ?? "",
    ]
    item["id"] = key(event)
    if let location = event.location, !location.isEmpty { item["location"] = location }
    // Only how many others: never who.
    let others = event.attendees?.filter { !$0.isCurrentUser && $0.participantType == .person }.count ?? 0
    if others > 0 { item["others"] = others }
    return item
  }
  emit(["events": events])

case "reminders":
  guard reminderAccess() else { emit(["error": "denied"], 2) }
  let predicate = store.predicateForIncompleteReminders(withDueDateStarting: nil, ending: nil, calendars: nil)
  var found: [EKReminder] = []
  let done = DispatchSemaphore(value: 0)
  store.fetchReminders(matching: predicate) { result in
    found = result ?? []
    done.signal()
  }
  _ = done.wait(timeout: .now() + 30)
  let reminders = found.prefix(maxItems).map { reminder -> [String: Any] in
    var item: [String: Any] = ["id": reminder.calendarItemIdentifier, "title": reminder.title ?? "", "list": reminder.calendar?.title ?? ""]
    if let components = reminder.dueDateComponents, let date = Calendar.current.date(from: components) {
      item["due"] = isoPlain.string(from: date)
    }
    return item
  }
  emit(["reminders": reminders])

case "add-event":
  let a = input()
  guard eventAccess() else { emit(["error": "denied"], 2) }
  let event = EKEvent(eventStore: store)
  event.title = text(a, "title")
  event.startDate = date(a, "start")
  event.isAllDay = a["allDay"] as? Bool ?? false
  // EventKit's all-day end is the last day itself; Otty's is the midnight after it.
  event.endDate = event.isAllDay ? date(a, "end").addingTimeInterval(-1) : date(a, "end")
  if !text(a, "location").isEmpty { event.location = text(a, "location") }
  if !text(a, "notes").isEmpty { event.notes = text(a, "notes") }
  event.calendar = store.defaultCalendarForNewEvents
  saved { try store.save(event, span: .thisEvent) }
  emit(["id": key(event), "modified": stamp(event)])

case "event":
  let a = input()
  guard eventAccess() else { emit(["error": "denied"], 2) }
  guard let event = find(text(a, "id")) else { emit(["error": "gone"]) }
  emit([
    "title": event.title ?? "", "start": isoPlain.string(from: event.startDate), "end": isoPlain.string(from: event.endDate),
    "allDay": event.isAllDay, "modified": stamp(event), "guests": event.hasAttendees || !event.calendar.allowsContentModifications,
  ])

case "move-event", "remove-event":
  let a = input()
  guard eventAccess() else { emit(["error": "denied"], 2) }
  guard let event = find(text(a, "id")) else { emit(["error": "gone"]) }
  if stamp(event) != text(a, "modified") || event.hasAttendees { emit(["error": "changed"]) }
  if command == "remove-event" {
    saved { try store.remove(event, span: .thisEvent) }
    emit([:])
  }
  event.startDate = date(a, "start")
  event.endDate = event.isAllDay ? date(a, "end").addingTimeInterval(-1) : date(a, "end")
  saved { try store.save(event, span: .thisEvent) }
  emit(["id": key(event), "modified": stamp(event)])

case "add-reminder":
  let a = input()
  guard reminderAccess() else { emit(["error": "denied"], 2) }
  let reminder = EKReminder(eventStore: store)
  reminder.title = text(a, "title")
  let named = text(a, "list")
  reminder.calendar = store.calendars(for: .reminder).first { $0.title == named } ?? store.defaultCalendarForNewReminders()
  if !text(a, "due").isEmpty {
    let due = date(a, "due")
    reminder.dueDateComponents = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: due)
    reminder.addAlarm(EKAlarm(absoluteDate: due))
  }
  saved { try store.save(reminder, commit: true) }
  emit(["id": reminder.calendarItemIdentifier, "list": reminder.calendar?.title ?? ""])

case "reminder":
  let reminder = reminderNamed(text(input(), "id"))
  emit(["title": reminder.title ?? "", "list": reminder.calendar?.title ?? ""])

case "complete-reminder":
  let a = input()
  let reminder = reminderNamed(text(a, "id"))
  reminder.isCompleted = a["done"] as? Bool ?? true
  saved { try store.save(reminder, commit: true) }
  emit([:])

case "remove-reminder":
  let reminder = reminderNamed(text(input(), "id"))
  saved { try store.remove(reminder, commit: true) }
  emit([:])

default:
  emit(["error": "usage"], 64)
}
