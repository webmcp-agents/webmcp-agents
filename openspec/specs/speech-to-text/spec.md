# speech-to-text Specification

## Purpose

Lets the person dictate into the chat's message box, with a model on their device, the browser's own recognition, or a hosted model behind the app's server, while keeping the choice to download a model and the fate of their audio in their hands.

## Requirements

### Requirement: R-STT-1 Dictation is offered only when a transcriber is available

The composer SHALL show a microphone button only when the app passes a transcriber, or when the manifest says the server transcribes (`transcription.enabled`), in which case the chat SHALL use the server's transcriber with no browser code. A transcriber the app passes SHALL win over the server's. Without either, the composer SHALL be as in v0.6.0 and the page SHALL load no speech code.

#### Scenario: No transcriber

- **WHEN** `<AgentChat>` renders without `transcriber` and the manifest has `transcription.enabled: false`
- **THEN** there is no microphone button and no speech module in the page's bundle

#### Scenario: A transcriber

- **WHEN** the app passes one
- **THEN** the composer shows a microphone button with an accessible name

#### Scenario: The server transcribes

- **WHEN** `<AgentChat agent={shopper} />` renders, with no `transcriber`, and the manifest has `transcription.enabled: true`
- **THEN** the composer shows the microphone button and dictation posts to the server's `/transcribe`

#### Scenario: The app's own engine wins

- **WHEN** the manifest enables transcription and the app passes `transcriber={createLocalTranscriber()}`
- **THEN** dictation runs on the device and nothing is posted to `/transcribe`

### Requirement: R-STT-2 Dictated words go into the message box and are not sent

While the person dictates, recognised text SHALL appear in the message box as it is recognised, at the caret, and SHALL stay there for the person to edit. Dictation SHALL never send the message.

#### Scenario: Dictate and send

- **WHEN** the person presses the microphone, says "add two mugs to my cart", and stops
- **THEN** those words are in the message box, the box has focus, and nothing was sent until they press Send

#### Scenario: Dictating into existing text

- **WHEN** the box holds "Please " with the caret at the end and the person dictates "check my order"
- **THEN** the box holds "Please check my order"

#### Scenario: Partial text

- **WHEN** the transcriber reports partial text and then a final text for the same phrase
- **THEN** the box shows the partial text, then the final text in its place, never both

### Requirement: R-STT-3 Pressing again stops, Escape discards

The person SHALL be able to stop dictation with the same button and keep the text, or cancel it with Escape and lose only what that dictation added. Closing the chat SHALL stop it.

#### Scenario: Stop

- **WHEN** the person presses the microphone button while it listens
- **THEN** listening ends, the last words are finalised, and the text stays

#### Scenario: Cancel

- **WHEN** the person presses Escape while it listens
- **THEN** listening ends and the box returns to what it held before this dictation

#### Scenario: The microphone is released

- **WHEN** dictation ends for any reason
- **THEN** the microphone track is stopped and the browser's recording indicator goes off

#### Scenario: A run is streaming

- **WHEN** the model is replying
- **THEN** the person can still dictate their next message

### Requirement: R-STT-4 The microphone is asked for only when the person presses the button

The chat SHALL request microphone access on the person's first press and never before. A refusal, a missing microphone or an insecure page SHALL each be explained in the chat's language, with the button left usable to try again.

#### Scenario: First press

- **WHEN** the person presses the microphone button for the first time
- **THEN** the browser's permission prompt appears, and listening starts when they allow it

#### Scenario: Permission refused

- **WHEN** the person or the browser refuses access
- **THEN** the chat says the microphone is blocked and how to allow it, and nothing is recorded

#### Scenario: No microphone

- **WHEN** the device has no audio input
- **THEN** the chat says no microphone was found

#### Scenario: Page load

- **WHEN** the page loads with a transcriber configured
- **THEN** no permission prompt appears

### Requirement: R-STT-5 An on-device model is downloaded only after the person agrees

Before an on-device model's first use, the chat SHALL say what will be downloaded and how large it is, and SHALL download only after the person confirms. The download SHALL show progress and be cancellable; a model already on the device SHALL load without asking.

#### Scenario: First use

- **WHEN** the person presses the microphone and the model is not on the device
- **THEN** the chat shows the model's name and size with a download button, and fetches nothing yet

#### Scenario: Progress and cancel

- **WHEN** the download is running and the person cancels
- **THEN** the download stops and the microphone button returns to idle

#### Scenario: Already downloaded

- **WHEN** the model is in the browser's cache
- **THEN** pressing the microphone loads it and starts listening, with wording for loading, not downloading

#### Scenario: The download fails

- **WHEN** the network drops mid-download
- **THEN** the chat says the download failed and offers to try again

### Requirement: R-STT-6 On-device dictation sends no audio anywhere

With an on-device transcriber or the browser's on-device recognition, the person's audio and its transcript SHALL NOT leave the device before the person sends the message. Where on-device recognition is not available, the browser transcriber SHALL report itself unavailable instead of using a cloud service.

#### Scenario: An on-device model

- **WHEN** the person dictates with an on-device model
- **THEN** no network request carries audio or transcript text

#### Scenario: The browser cannot recognise on the device

- **WHEN** the browser has no on-device recognition for the language
- **THEN** the browser transcriber is unavailable and says why, and no audio is sent to a recognition service

### Requirement: R-STT-7 Hosted dictation goes through the app's own endpoint

With a hosted transcriber, audio SHALL be sent only to the app's transcription endpoint. The provider's key SHALL stay on the server, and the endpoint SHALL refuse audio over its duration and size limits and requests its guards reject.

#### Scenario: A hosted model

- **WHEN** the person dictates with a hosted transcriber
- **THEN** audio goes to the app's endpoint, text comes back, and no request from the browser carries a provider key

#### Scenario: Too long

- **WHEN** a single dictation passes the endpoint's duration limit
- **THEN** the endpoint ends it, the text so far stays in the box, and the chat says the limit was reached

#### Scenario: The endpoint is not configured

- **WHEN** the endpoint has no key for its model
- **THEN** it names the missing key in the server log, and the chat says dictation is not set up

#### Scenario: Text arrives phrase by phrase

- **WHEN** the person says two sentences with a pause between them
- **THEN** the first sentence's text is in the box before they finish the second

### Requirement: R-STT-8 The language follows the chat

A transcriber SHALL recognise in the chat's locale unless the app names a language. A transcriber that cannot recognise that language SHALL report itself unavailable with the reason, never transcribe in another language without saying so.

#### Scenario: An Arabic page

- **WHEN** the chat's locale is `ar` and the app passes the multilingual on-device model
- **THEN** speech is recognised as Arabic and inserted right to left

#### Scenario: An English-only model on an Arabic page

- **WHEN** the chat's locale is `ar` and the app passes an English-only model
- **THEN** the microphone button explains that this model does not support Arabic

### Requirement: R-STT-9 The on-device models are a named set

The on-device transcriber SHALL offer these models by name: Whisper base (the default) and Whisper small for English, Arabic and Spanish; Moonshine base for English; Moonshine tiny for Arabic; and Voxtral Realtime, which SHALL be offered only where WebGPU is available.

#### Scenario: The default

- **WHEN** the app creates an on-device transcriber without naming a model
- **THEN** it uses Whisper base

#### Scenario: Voxtral without WebGPU

- **WHEN** the app names Voxtral Realtime and the browser has no WebGPU
- **THEN** the transcriber is unavailable and says it needs WebGPU

#### Scenario: A picker

- **WHEN** the app offers several models
- **THEN** the chat lists them with their size and whether each is already on the device

#### Scenario: A model with license terms

- **WHEN** the app names Moonshine tiny for Arabic, whose license limits commercial use
- **THEN** it is used only because the app named it: no default and no automatic choice ever selects it, and its reference page states the license terms

### Requirement: R-STT-10 Listening state is visible and announced

The microphone button SHALL show whether it is idle, preparing, listening or stopping, SHALL show the input level while it listens, and SHALL announce listening started and stopped once each to assistive technology.

#### Scenario: Listening

- **WHEN** dictation starts
- **THEN** the button's pressed state is set, a level meter moves with the person's voice, and a polite live region says listening has started

#### Scenario: Reduced motion

- **WHEN** the person prefers reduced motion
- **THEN** the listening state is shown without the animated meter
