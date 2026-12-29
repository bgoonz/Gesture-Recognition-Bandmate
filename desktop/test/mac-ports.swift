// Run on a Mac while the app is open: are the two MIDI ports it makes for Logic there?
import CoreMIDI

func name(_ port: MIDIEndpointRef) -> String {
    var name: Unmanaged<CFString>?
    MIDIObjectGetStringProperty(port, kMIDIPropertyDisplayName, &name)
    return name.map { $0.takeRetainedValue() as String } ?? "?"
}
let sources = (0..<MIDIGetNumberOfSources()).map { name(MIDIGetSource($0)) }
let destinations = (0..<MIDIGetNumberOfDestinations()).map { name(MIDIGetDestination($0)) }
print("Logic can listen to:", sources, "and send its clock to:", destinations)
guard sources.contains("Bandmate"), destinations.contains("Bandmate Clock") else { fatalError("a port is missing") }
