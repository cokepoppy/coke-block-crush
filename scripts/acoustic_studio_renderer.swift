import Foundation
import AVFoundation

struct NoteEvent: Decodable {
    let midi: UInt8
    let vel: UInt8
    let startSec: Double
    let durSec: Double
    let pitchBend: Int? // optional 0..16383 (8192 = center)
}

struct LayerSpec: Decodable {
    let soundfont: String? // optional override per layer
    let program: UInt8
    let bankLSB: UInt8?
    let isPercussion: Bool?
    let volume: Float?
    let pan: Float? // -1.0 .. 1.0
    let lowpassHz: Float? // optional per-layer gentle EQ
    let highpassHz: Float?
    let notes: [NoteEvent]
}

struct TrackSpec: Decodable {
    let name: String
    let durationSec: Double
    let reverbWet: Float? // 0..100
    let reverbPreset: String? // smallRoom, mediumRoom, mediumHall, cathedral
    let layers: [LayerSpec]
}

struct ScoreFile: Decodable {
    let sampleRate: Double?
    let tracks: [TrackSpec]
}

func parseReverbPreset(_ name: String?) -> AVAudioUnitReverbPreset {
    switch name ?? "smallRoom" {
    case "mediumRoom": return .mediumRoom
    case "largeRoom": return .largeRoom
    case "mediumHall": return .mediumHall
    case "mediumChamber": return .mediumChamber
    case "largeChamber": return .largeChamber
    case "plate": return .plate
    default: return .smallRoom
    }
}

func renderTrack(track: TrackSpec, defaultSfUrl: URL, sampleRate: Double, outDir: URL) throws {
    let engine = AVAudioEngine()
    let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 2)!

    let layerMixer = AVAudioMixerNode()
    engine.attach(layerMixer)

    let reverb = AVAudioUnitReverb()
    reverb.loadFactoryPreset(parseReverbPreset(track.reverbPreset))
    reverb.wetDryMix = track.reverbWet ?? 10.0
    engine.attach(reverb)
    engine.connect(layerMixer, to: reverb, format: format)
    engine.connect(reverb, to: engine.mainMixerNode, format: format)

    struct ScheduledEvent {
        let frame: Int
        let layerIdx: Int
        let isNoteOn: Bool
        let midi: UInt8
        let vel: UInt8
        let pitchBend: Int?
    }

    var samplers: [AVAudioUnitSampler] = []
    var events: [ScheduledEvent] = []

    for (idx, layer) in track.layers.enumerated() {
        let sampler = AVAudioUnitSampler()
        engine.attach(sampler)

        var lastNode: AVAudioNode = sampler
        if layer.lowpassHz != nil || layer.highpassHz != nil {
            let eq = AVAudioUnitEQ(numberOfBands: 2)
            eq.bands[0].filterType = .highPass
            eq.bands[0].frequency = layer.highpassHz ?? 20.0
            eq.bands[0].bypass = (layer.highpassHz == nil)
            eq.bands[1].filterType = .lowPass
            eq.bands[1].frequency = layer.lowpassHz ?? 20000.0
            eq.bands[1].bypass = (layer.lowpassHz == nil)
            engine.attach(eq)
            engine.connect(lastNode, to: eq, format: format)
            lastNode = eq
        }

        engine.connect(lastNode, to: layerMixer, format: format)
        sampler.volume = layer.volume ?? 1.0
        sampler.stereoPan = layer.pan ?? 0.0
        samplers.append(sampler)

        for n in layer.notes {
            let startFrame = max(0, Int((n.startSec * sampleRate).rounded()))
            let endFrame = max(startFrame + 32, Int(((n.startSec + n.durSec) * sampleRate).rounded()))
            events.append(ScheduledEvent(frame: startFrame, layerIdx: idx, isNoteOn: true, midi: n.midi, vel: n.vel, pitchBend: n.pitchBend))
            events.append(ScheduledEvent(frame: endFrame, layerIdx: idx, isNoteOn: false, midi: n.midi, vel: 0, pitchBend: nil))
        }
    }

    // Sort events by frame; note-off before note-on on same frame
    events.sort { a, b in
        if a.frame != b.frame { return a.frame < b.frame }
        return !a.isNoteOn && b.isNoteOn
    }

    let chunkFrames: AVAudioFrameCount = 32 // ~0.725ms timing accuracy
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: chunkFrames)
    try engine.start()

    // Load soundbank instruments after engine start
    for (idx, layer) in track.layers.enumerated() {
        let sfUrl = layer.soundfont != nil ? URL(fileURLWithPath: layer.soundfont!) : defaultSfUrl
        let bankMSB: UInt8 = (layer.isPercussion == true)
            ? UInt8(kAUSampler_DefaultPercussionBankMSB)
            : UInt8(kAUSampler_DefaultMelodicBankMSB)
        let bankLSB: UInt8 = layer.bankLSB ?? UInt8(kAUSampler_DefaultBankLSB)
        try samplers[idx].loadSoundBankInstrument(at: sfUrl, program: layer.program, bankMSB: bankMSB, bankLSB: bankLSB)
        // Reset expression & sustain
        samplers[idx].sendController(7, withValue: 127, onChannel: 0)
        samplers[idx].sendController(11, withValue: 127, onChannel: 0)
    }

    let totalFrames = max(Int(sampleRate * 0.05), Int((track.durationSec * sampleRate).rounded()))
    let outUrl = outDir.appendingPathComponent("\(track.name).wav")
    if FileManager.default.fileExists(atPath: outUrl.path) {
        try FileManager.default.removeItem(at: outUrl)
    }

    let outFile = try AVAudioFile(
        forWriting: outUrl,
        settings: [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: 2,
            AVLinearPCMBitDepthKey: 32,
            AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false
        ]
    )

    let renderBuf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: chunkFrames)!
    var currentFrame = 0
    var evIdx = 0
    var peak: Float = 0.0

    while currentFrame < totalFrames {
        let nextFrame = min(totalFrames, currentFrame + Int(chunkFrames))
        while evIdx < events.count && events[evIdx].frame < nextFrame {
            let ev = events[evIdx]
            let sampler = samplers[ev.layerIdx]
            if ev.isNoteOn {
                if let pb = ev.pitchBend {
                    sampler.sendPitchBend(UInt16(max(0, min(16383, pb))), onChannel: 0)
                }
                sampler.startNote(ev.midi, withVelocity: ev.vel, onChannel: 0)
            } else {
                sampler.stopNote(ev.midi, onChannel: 0)
            }
            evIdx += 1
        }

        let framesToRender = AVAudioFrameCount(nextFrame - currentFrame)
        let status = try engine.renderOffline(framesToRender, to: renderBuf)
        switch status {
        case .success:
            if let ch0 = renderBuf.floatChannelData?[0], let ch1 = renderBuf.floatChannelData?[1] {
                for i in 0..<Int(renderBuf.frameLength) {
                    peak = max(peak, max(abs(ch0[i]), abs(ch1[i])))
                }
            }
            try outFile.write(from: renderBuf)
        case .insufficientDataFromInputNode:
            break
        case .cannotDoInCurrentContext:
            continue
        case .error:
            throw NSError(domain: "AcousticStudioRenderer", code: 1, userInfo: [NSLocalizedDescriptionKey: "Offline render failed for \(track.name)"])
        @unknown default:
            break
        }
        currentFrame = nextFrame
    }

    engine.stop()
    print(String(format: "  [RENDER] %-20s dur=%.3fs peak=%.4f", (track.name as NSString).utf8String!, track.durationSec, peak))
}

// CLI parsing
var soundfontPath = "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls"
var scorePath = ""
var outDirPath = ""

var i = 1
let args = CommandLine.arguments
while i < args.count {
    switch args[i] {
    case "--soundfont":
        i += 1; if i < args.count { soundfontPath = args[i] }
    case "--score":
        i += 1; if i < args.count { scorePath = args[i] }
    case "--out-dir":
        i += 1; if i < args.count { outDirPath = args[i] }
    default:
        break
    }
    i += 1
}

guard !scorePath.isEmpty && !outDirPath.isEmpty else {
    fputs("Usage: acoustic_studio_renderer --soundfont <sf2/dls> --score <score.json> --out-dir <dir>\n", stderr)
    exit(1)
}

do {
    let data = try Data(contentsOf: URL(fileURLWithPath: scorePath))
    let score = try JSONDecoder().decode(ScoreFile.self, from: data)
    let outDir = URL(fileURLWithPath: outDirPath)
    try FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
    let sfUrl = URL(fileURLWithPath: soundfontPath)
    let sr = score.sampleRate ?? 44100.0
    print("[AcousticStudioRenderer] SoundFont: \(soundfontPath) | Tracks: \(score.tracks.count) | SR: \(Int(sr))Hz")
    for track in score.tracks {
        try renderTrack(track: track, defaultSfUrl: sfUrl, sampleRate: sr, outDir: outDir)
    }
    print("[AcousticStudioRenderer] Done.")
} catch {
    fputs("ERROR: \(error)\n", stderr)
    exit(1)
}
