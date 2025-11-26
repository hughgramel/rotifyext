// Offscreen document for audio playback
let currentAudio = null;

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "playAudio") {
        playAudio(request.audioDataUri, request.volume);
        sendResponse({ success: true });
    } else if (request.action === "pauseAudio") {
        if (currentAudio) {
            currentAudio.pause();
        }
        sendResponse({ success: true });
    } else if (request.action === "resumeAudio") {
        if (currentAudio) {
            currentAudio.play();
        }
        sendResponse({ success: true });
    } else if (request.action === "stopAudio") {
        if (currentAudio) {
            currentAudio.pause();
            currentAudio.currentTime = 0;
        }
        sendResponse({ success: true });
    } else if (request.action === "setVolume") {
        if (currentAudio) {
            currentAudio.volume = request.volume;
        }
        sendResponse({ success: true });
    } else if (request.action === "seekTo") {
        if (currentAudio) {
            currentAudio.currentTime = request.time;
        }
        sendResponse({ success: true });
    } else if (request.action === "getAudioState") {
        sendResponse({
            currentTime: currentAudio ? currentAudio.currentTime : 0,
            duration: currentAudio ? currentAudio.duration : 0,
            paused: currentAudio ? currentAudio.paused : true
        });
    }
    return true;
});

function playAudio(dataUri, volume) {
    if (currentAudio) {
        currentAudio.pause();
    }

    currentAudio = new Audio(dataUri);
    currentAudio.volume = volume || 1.0;

    currentAudio.play().catch(e => {
        console.error("Audio play failed:", e);
        chrome.runtime.sendMessage({
            action: "audioError",
            error: e.message
        });
    });

    // When audio ends, notify background
    currentAudio.onended = () => {
        chrome.runtime.sendMessage({
            action: "audioEnded"
        });
    };

    // Update playback progress
    currentAudio.ontimeupdate = () => {
        if (currentAudio) {
            const progress = (currentAudio.currentTime / currentAudio.duration) * 100;
            chrome.runtime.sendMessage({
                action: "audioProgress",
                currentTime: currentAudio.currentTime,
                duration: currentAudio.duration,
                progress: progress
            });
        }
    };
}
