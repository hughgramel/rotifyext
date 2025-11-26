// Background script for persistent audio playback and generation
let audioSegments = [];
let currentSegmentIndex = 0;
let isPlaying = false;
let currentVolume = 1.0;
let currentAudioState = { currentTime: 0, duration: 0 };

// Generation state
let isGenerating = false;
let generationProgress = {
    percentage: 0,
    title: '',
    details: ''
};

// Offscreen document management
let offscreenDocumentCreated = false;

async function setupOffscreenDocument() {
    if (offscreenDocumentCreated) return;

    try {
        await chrome.offscreen.createDocument({
            url: 'offscreen.html',
            reasons: ['AUDIO_PLAYBACK'],
            justification: 'Playing translated audio segments'
        });
        offscreenDocumentCreated = true;
        console.log('[Rotify] Offscreen document created');
    } catch (error) {
        // Document might already exist
        if (!error.message.includes('Only a single offscreen')) {
            console.error('[Rotify] Error creating offscreen document:', error);
        } else {
            offscreenDocumentCreated = true;
        }
    }
}

// Listen for messages from popup and offscreen document
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "generateAudio") {
        generateAudio(request.text, request.language, request.brainRotEnabled);
        sendResponse({ success: true });
    } else if (request.action === "getGenerationProgress") {
        sendResponse({
            isGenerating: isGenerating,
            progress: generationProgress
        });
    } else if (request.action === "loadAudioSegments") {
        audioSegments = request.segments;
        currentSegmentIndex = request.index || 0;
        sendResponse({ success: true });
    } else if (request.action === "playSegment") {
        playSegment(request.index);
        sendResponse({ success: true });
    } else if (request.action === "pauseAudio") {
        chrome.runtime.sendMessage({ action: "pauseAudio" });
        isPlaying = false;
        sendResponse({ success: true });
    } else if (request.action === "resumeAudio") {
        chrome.runtime.sendMessage({ action: "resumeAudio" });
        isPlaying = true;
        sendResponse({ success: true });
    } else if (request.action === "stopAudio") {
        chrome.runtime.sendMessage({ action: "stopAudio" });
        isPlaying = false;
        sendResponse({ success: true });
    } else if (request.action === "getPlaybackState") {
        sendResponse({
            isPlaying: isPlaying,
            currentSegmentIndex: currentSegmentIndex,
            currentTime: currentAudioState.currentTime,
            duration: currentAudioState.duration
        });
    } else if (request.action === "setVolume") {
        currentVolume = request.volume;
        chrome.runtime.sendMessage({
            action: "setVolume",
            volume: request.volume
        });
        sendResponse({ success: true });
    } else if (request.action === "seekTo") {
        chrome.runtime.sendMessage({
            action: "seekTo",
            time: request.time
        });
        sendResponse({ success: true });
    } else if (request.action === "audioEnded") {
        // Audio segment finished, play next
        if (currentSegmentIndex < audioSegments.length - 1) {
            playSegment(currentSegmentIndex + 1);
        } else {
            isPlaying = false;
            chrome.runtime.sendMessage({
                action: "playbackComplete"
            }).catch(() => {});
        }
    } else if (request.action === "audioProgress") {
        // Update current audio state
        currentAudioState.currentTime = request.currentTime;
        currentAudioState.duration = request.duration;

        // Forward to popup
        chrome.runtime.sendMessage({
            action: "playbackProgress",
            progress: request.progress,
            currentTime: request.currentTime,
            duration: request.duration
        }).catch(() => {});
    } else if (request.action === "audioError") {
        console.error('[Rotify] Audio error:', request.error);
        isPlaying = false;
    }
    return true;
});

async function playSegment(index) {
    if (index < 0 || index >= audioSegments.length) return;

    await setupOffscreenDocument();

    currentSegmentIndex = index;
    const segment = audioSegments[index];

    // Save current segment to storage
    chrome.storage.local.set({ currentSegmentIndex: index });

    // Send audio to offscreen document
    chrome.runtime.sendMessage({
        action: "playAudio",
        audioDataUri: segment.audioDataUri,
        volume: currentVolume
    });

    isPlaying = true;

    // Send to content script for subtitles
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
            chrome.tabs.sendMessage(tabs[0].id, {
                action: "playAudio",
                audioDataUri: segment.audioDataUri,
                subtitleText: segment.translatedText
            }).catch(() => {});
        }
    });

    // Notify popup if it's open
    chrome.runtime.sendMessage({
        action: "playbackStateChanged",
        isPlaying: true,
        currentSegmentIndex: index
    }).catch(() => {});
}

// Parse transcript into timestamped segments
function parseTranscript(text) {
    const segments = [];
    const lines = text.split('\n');

    for (let line of lines) {
        const match = line.match(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*(.+)$/);
        if (match) {
            const timestamp = match[1];
            const content = match[2].trim();
            if (content) {
                segments.push({
                    timestamp: timestamp,
                    originalText: content,
                    translatedText: null,
                    audioDataUri: null
                });
            }
        }
    }

    if (segments.length === 0) {
        segments.push({
            timestamp: '0:00',
            originalText: text,
            translatedText: null,
            audioDataUri: null
        });
    }

    return segments;
}

// Update progress and notify popup
function updateProgress(percentage, title, details) {
    generationProgress = { percentage, title, details };

    chrome.runtime.sendMessage({
        action: "generationProgress",
        progress: generationProgress
    }).catch(() => {});
}

// Generate audio in background
async function generateAudio(text, language, brainRotEnabled) {
    if (isGenerating) {
        console.log("[Rotify] Already generating, ignoring request");
        return;
    }

    isGenerating = true;
    audioSegments = [];

    try {
        // Get API key from storage
        const result = await chrome.storage.local.get(['openaiKey']);
        if (!result.openaiKey) {
            throw new Error('No API key found');
        }

        const apiKey = result.openaiKey;

        // Step 1: Parse transcript
        updateProgress(5, 'Parsing transcript...', 'Breaking down into segments');
        const segments = parseTranscript(text);
        console.log(`[Rotify] Parsed ${segments.length} segments`);

        // Step 2: Translate each segment
        updateProgress(10, 'Translating segments...', `0 / ${segments.length} segments translated`);

        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const translateProgress = 10 + (40 * (i / segments.length));
            updateProgress(
                translateProgress,
                'Translating segments...',
                `${i + 1} / ${segments.length} segments - [${segment.timestamp}]`
            );

            const translationResponse = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: "gpt-4o-mini",
                    messages: [
                        {
                            role: "system",
                            content: `You are a helpful translator. Translate the following text into ${language}. Only return the translated text, nothing else.`
                        },
                        {
                            role: "user",
                            content: segment.originalText
                        }
                    ]
                })
            });

            if (!translationResponse.ok) {
                const err = await translationResponse.json();
                throw new Error(err.error?.message || 'Translation failed');
            }

            const translationData = await translationResponse.json();
            segment.translatedText = translationData.choices[0].message.content;
            console.log(`[Rotify] Translated segment ${i + 1}: ${segment.translatedText.substring(0, 50)}...`);
        }

        // Step 3: Generate audio for each segment
        updateProgress(50, 'Generating audio...', `0 / ${segments.length} audio segments generated`);

        for (let i = 0; i < segments.length; i++) {
            const segment = segments[i];
            const audioProgress = 50 + (45 * (i / segments.length));
            updateProgress(
                audioProgress,
                'Generating audio...',
                `${i + 1} / ${segments.length} audio segments - [${segment.timestamp}]`
            );

            const ttsResponse = await fetch('https://api.openai.com/v1/audio/speech', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: "tts-1",
                    input: segment.translatedText,
                    voice: "alloy"
                })
            });

            if (!ttsResponse.ok) {
                const err = await ttsResponse.json();
                throw new Error(err.error?.message || 'TTS failed');
            }

            const audioBlob = await ttsResponse.blob();

            // Convert Blob to Data URI
            const base64data = await new Promise((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result);
                reader.readAsDataURL(audioBlob);
            });

            segment.audioDataUri = base64data;
            audioSegments.push(segment);
            console.log(`[Rotify] Generated audio for segment ${i + 1}`);
        }

        // Complete!
        updateProgress(100, 'Complete!', `${segments.length} segments ready to play`);

        // Save audio segments to storage
        await chrome.storage.local.set({
            audioSegments: audioSegments,
            currentSegmentIndex: 0
        });

        currentSegmentIndex = 0;

        // Notify popup that generation is complete
        chrome.runtime.sendMessage({
            action: "generationComplete",
            segments: audioSegments
        }).catch(() => {});

        console.log("[Rotify] Audio generation complete!");

    } catch (error) {
        console.error("[Rotify] Generation error:", error);

        chrome.runtime.sendMessage({
            action: "generationError",
            error: error.message
        }).catch(() => {});
    } finally {
        isGenerating = false;
    }
}
