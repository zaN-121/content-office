# Orbit Kelam test film: "Rumah di Jalan Kenari, 1943" (30 s, 1080×1920, 24 fps)

A one-place story of our own: Rani walks a derelict colonial house with an oil lamp; something tall comes down the corridor behind her; she runs up the stair into a dead end. No voice, no subtitles; one archive stamp. Every row of CHANGES.md appears once.

| Seconds | Shot | What it tests |
|---|---|---|
| 0.0-3.0 | Locked-off wide down the fogged corridor, Rani small at the edge, a far lamp; the stamp types in. Alive layer only (fidget). | painted world, practical light, fog, archive interrupts |
| 3.0-7.0 | Creeping push-in on Rani (listen, freeze); the face lit from below; the pupil shrinks. | anime face, light-driven face shadow, fear, shallow focus |
| 7.0-9.0 | Rack focus from her face to the tall `real` figure far behind her; the far lamp dims. | the thing in the blur, the lamp dies |
| 9.0-13.0 | **POV Rani**: she turns, runs, whips a look back at 11.0, reaches the stair. Lamp and hand in the lower frame, lit by it. | POV rig, exertion, scared run |
| 13.0-14.5 | Close-up terror on the stair (pinpoint pupil, sweat). | face reaction after a dread beat |
| 14.5-15.2 | Low shot from behind, climbing. | low angle |
| 15.2-17.0 | **POV Rani**: the hall, a stumble, the jammed boarded door. | obstacles, stumble |
| 17.0-21.0 | **POV of the creature**: smooth, no bob, a hand coming up into frame. One stinger at 17.0. | borrowed eyes |
| 21.0-24.0 | Dolly zoom on Rani's hollow face against the barred window; the lamp dies at 23.9. | dolly zoom, hollow, the lamp dies |
| 24.0-27.0 | Black; breath only; it stops. | silence as a weapon |
| 27.0-30.0 | The corridor again, empty, lamps relit, one door now ajar. | the empty orbit |

Choreography covered on screen: idle (fidget), listen, freeze, turn in place, start from still, scared run, stairs up, stumble, push door, shoulder door, turn, stagger back, cower, slide down; the creature's loom, stalk (feet slower than the body: it glides), stairs, reach. The alive layer (breath, weight, blinks, hair, cloth) runs in every shot.

Score: drone with a beating pair, two string clusters, a thin scrape while she runs, a high tone while it hunts, one stinger; no drums. Foley: footsteps from the gait phase, heartbeat and breath from her stress, creaks, a jammed door, a reversed whisper.

Build: `sh build.sh` (renders in a folder outside this one). Order: tests, events (`core/render/events.mjs`), `audio.py`, `video.mjs`, `mux.sh`, readcheck.
