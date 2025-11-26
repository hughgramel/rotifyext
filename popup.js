document.addEventListener('DOMContentLoaded', () => {
    const settingsBtn = document.getElementById('settings-btn');
    const saveKeyBtn = document.getElementById('save-key-btn');
    const openaiKeyInput = document.getElementById('openai-key');
    const generateBtn = document.getElementById('generate-audio-btn');
    const transcriptText = document.getElementById('transcript-text');
    const fileUpload = document.getElementById('file-upload');
    const brainRotToggle = document.getElementById('brain-rot-toggle');
    const statusMessage = document.getElementById('status-message');
    const resultArea = document.getElementById('result-area');
    const panoptoDownloadBtn = document.getElementById('panopto-download-btn');
    const settingsPanel = document.getElementById('settings-panel');
    const testBrainRotBtn = document.getElementById('test-brain-rot-btn');

    // Progress elements
    const progressContainer = document.getElementById('progress-container');
    const progressTitle = document.getElementById('progress-title');
    const progressPercentage = document.getElementById('progress-percentage');
    const progressBar = document.getElementById('progress-bar');
    const progressDetails = document.getElementById('progress-details');

    // Audio player elements
    const audioPlayer = document.getElementById('audio-player');
    const playPauseBtn = document.getElementById('play-pause-btn');
    const stopBtn = document.getElementById('stop-btn');
    const prevBtn = document.getElementById('prev-btn');
    const nextBtn = document.getElementById('next-btn');
    const timelineSlider = document.getElementById('timeline-slider');
    const volumeSlider = document.getElementById('volume-slider');
    const audioDuration = document.getElementById('audio-duration');
    const currentSegment = document.getElementById('current-segment');

    // Audio state
    let audioSegments = [];
    let currentSegmentIndex = 0;
    let isPlaying = false;
    let playbackUpdateInterval = null;

    // Check if we are on Panopto
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0] && tabs[0].url.includes("panopto.com")) {
            if (panoptoDownloadBtn) panoptoDownloadBtn.classList.remove('hidden');
        }
    });

    if (panoptoDownloadBtn) {
        panoptoDownloadBtn.addEventListener('click', () => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs[0]) {
                    chrome.tabs.sendMessage(tabs[0].id, { action: "downloadTranscript" });
                }
            });
        });
    }

    // Load saved settings, transcript, and audio segments
    chrome.storage.local.get(['openaiKey', 'transcriptText', 'audioSegments', 'currentSegmentIndex', 'audioVolume'], (result) => {
        // Load API key
        if (result.openaiKey) {
            openaiKeyInput.value = result.openaiKey;
        } else if (typeof CONFIG !== 'undefined' && CONFIG.OPENAI_API_KEY) {
            // Pre-fill from config.js for demo
            openaiKeyInput.value = CONFIG.OPENAI_API_KEY;
            // Auto-save it to storage so other parts work if they rely on storage
            chrome.storage.local.set({ openaiKey: CONFIG.OPENAI_API_KEY });
        }

        // Restore transcript text
        if (result.transcriptText) {
            transcriptText.value = result.transcriptText;
        }

        // Restore volume
        if (result.audioVolume !== undefined) {
            volumeSlider.value = result.audioVolume * 100;
        }

        // Check if generation is in progress
        chrome.runtime.sendMessage({ action: "getGenerationProgress" }, (response) => {
            if (response && response.isGenerating) {
                // Show progress UI
                progressContainer.classList.remove('hidden');
                audioPlayer.classList.add('hidden');
                generateBtn.disabled = true;
                updateProgress(
                    response.progress.percentage,
                    response.progress.title,
                    response.progress.details
                );
            }
        });

        // Restore audio segments and player state
        if (result.audioSegments && result.audioSegments.length > 0) {
            audioSegments = result.audioSegments;
            currentSegmentIndex = result.currentSegmentIndex || 0;

            // Send segments to background script
            chrome.runtime.sendMessage({
                action: "loadAudioSegments",
                segments: audioSegments,
                index: currentSegmentIndex
            });

            // Get current playback state from background
            chrome.runtime.sendMessage({ action: "getPlaybackState" }, (response) => {
                if (response) {
                    isPlaying = response.isPlaying;
                    currentSegmentIndex = response.currentSegmentIndex;
                    updatePlayerUI();
                }
            });

            audioPlayer.classList.remove('hidden');
            updatePlayerUI();
            startPlaybackUpdates();
        }
    });

    // Listen for messages from background script
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "playbackStateChanged") {
            isPlaying = request.isPlaying;
            currentSegmentIndex = request.currentSegmentIndex;
            playPauseBtn.textContent = isPlaying ? '⏸️' : '▶️';
            updatePlayerUI();
        } else if (request.action === "playbackProgress") {
            timelineSlider.value = request.progress || 0;
        } else if (request.action === "playbackComplete") {
            isPlaying = false;
            playPauseBtn.textContent = '▶️';
            showStatus('Playback complete!', 'success');
        } else if (request.action === "generationProgress") {
            // Update progress UI from background script
            updateProgress(
                request.progress.percentage,
                request.progress.title,
                request.progress.details
            );
        } else if (request.action === "generationComplete") {
            // Generation completed successfully
            audioSegments = request.segments;
            currentSegmentIndex = 0;

            showStatus('Audio generation complete!', 'success');

            // Send segments to background script for playback
            chrome.runtime.sendMessage({
                action: "loadAudioSegments",
                segments: audioSegments,
                index: 0
            });

            // Show audio player
            setTimeout(() => {
                progressContainer.classList.add('hidden');
                audioPlayer.classList.remove('hidden');
                updatePlayerUI();
                startPlaybackUpdates();
                generateBtn.disabled = false;
            }, 1000);
        } else if (request.action === "generationError") {
            // Generation failed
            showStatus('Error: ' + request.error, 'error');
            progressContainer.classList.add('hidden');
            generateBtn.disabled = false;
        }
    });

    // Save transcript text whenever it changes
    transcriptText.addEventListener('input', () => {
        chrome.storage.local.set({ transcriptText: transcriptText.value });
    });

    // Toggle Settings
    settingsBtn.addEventListener('click', () => {
        settingsPanel.classList.toggle('hidden');
    });

    // Save API Keys
    saveKeyBtn.addEventListener('click', () => {
        const openaiKey = openaiKeyInput.value.trim();

        chrome.storage.local.set({
            openaiKey: openaiKey
        }, () => {
            showStatus('API Key saved!', 'success');
            setTimeout(() => settingsPanel.classList.add('hidden'), 1000);
        });
    });

    // Handle File Upload
    fileUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (e) => {
                transcriptText.value = e.target.result;
            };
            reader.readAsText(file);

            // Update label
            const label = document.querySelector('.file-label');
            label.textContent = `File: ${file.name}`;
            label.style.borderColor = '#00ffcc';
            label.style.color = '#00ffcc';
        }
    });

    // Brain Rot Toggle
    brainRotToggle.addEventListener('change', (e) => {
        if (e.target.checked) {
            document.body.classList.add('brain-rot-active');
        } else {
            document.body.classList.remove('brain-rot-active');
        }
    });

    // Update progress UI
    function updateProgress(percentage, title, details) {
        progressBar.style.width = `${percentage}%`;
        progressPercentage.textContent = `${Math.round(percentage)}%`;
        if (title) progressTitle.textContent = title;
        if (details) progressDetails.textContent = details;
    }

    // Generate Button
    if (generateBtn) {
        generateBtn.addEventListener('click', async () => {
            let text = transcriptText.value.trim();
            const language = document.getElementById('language-select').value;

            if (!text) {
                showStatus('Please enter some text or upload a file.', 'error');
                return;
            }

            // Truncate to first ~4 minutes
            console.log("[Rotify] Original text length:", text.length);
            if (text.length > 4000) {
                console.log("[Rotify] Truncating text (First ~4 mins)...");
                text = text.substring(0, 4000);
            }

            // Check for API key
            chrome.storage.local.get(['openaiKey'], async (result) => {
                if (!result.openaiKey) {
                    showStatus('Please set your OpenAI API Key in settings.', 'error');
                    settingsPanel.classList.remove('hidden');
                    return;
                }

                // Pause the Panopto video
                chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                    if (tabs[0]) {
                        chrome.tabs.sendMessage(tabs[0].id, { action: "pauseVideo" });
                    }
                });

                // IMMEDIATE ACTION: Show the panel if Brain Rot is enabled
                const brainRotEnabled = brainRotToggle.checked;
                if (brainRotEnabled) {
                    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs[0]) {
                            chrome.tabs.sendMessage(tabs[0].id, {
                                action: "activateBrainRot"
                            });
                        }
                    });
                }

                // Show progress container
                progressContainer.classList.remove('hidden');
                audioPlayer.classList.add('hidden');
                generateBtn.disabled = true;
                updateProgress(0, 'Starting...', 'Preparing to generate audio');

                // Send generation request to background script
                chrome.runtime.sendMessage({
                    action: "generateAudio",
                    text: text,
                    language: language,
                    brainRotEnabled: brainRotEnabled
                });
            });
        });
    }

    // Audio Player Functions
    function updatePlayerUI() {
        if (audioSegments.length === 0) {
            currentSegment.textContent = 'No audio loaded';
            audioDuration.textContent = '0:00 / 0:00';
            return;
        }

        const segment = audioSegments[currentSegmentIndex];
        currentSegment.textContent = `[${segment.timestamp}] ${segment.translatedText}`;
        audioDuration.textContent = `Segment ${currentSegmentIndex + 1} / ${audioSegments.length}`;

        // Update button states
        prevBtn.disabled = currentSegmentIndex === 0;
        nextBtn.disabled = currentSegmentIndex === audioSegments.length - 1;
    }

    function playSegment(index) {
        if (index < 0 || index >= audioSegments.length) return;

        currentSegmentIndex = index;
        chrome.storage.local.set({ currentSegmentIndex: index });

        // Tell background script to play this segment
        chrome.runtime.sendMessage({
            action: "playSegment",
            index: index
        });

        updatePlayerUI();
    }

    function startPlaybackUpdates() {
        if (playbackUpdateInterval) {
            clearInterval(playbackUpdateInterval);
        }

        playbackUpdateInterval = setInterval(() => {
            chrome.runtime.sendMessage({ action: "getPlaybackState" }, (response) => {
                if (response) {
                    isPlaying = response.isPlaying;
                    currentSegmentIndex = response.currentSegmentIndex;
                    playPauseBtn.textContent = isPlaying ? '⏸️' : '▶️';

                    if (response.duration > 0) {
                        const progress = (response.currentTime / response.duration) * 100;
                        timelineSlider.value = progress || 0;
                    }
                }
            });
        }, 100);
    }

    playPauseBtn.addEventListener('click', () => {
        if (audioSegments.length === 0) return;

        if (isPlaying) {
            chrome.runtime.sendMessage({ action: "pauseAudio" });
            isPlaying = false;
            playPauseBtn.textContent = '▶️';
        } else {
            // Check if we need to start fresh or resume
            chrome.runtime.sendMessage({ action: "getPlaybackState" }, (response) => {
                if (response && response.currentTime > 0 && response.currentSegmentIndex === currentSegmentIndex) {
                    // Resume current segment
                    chrome.runtime.sendMessage({ action: "resumeAudio" });
                } else {
                    // Start from current segment
                    playSegment(currentSegmentIndex);
                }
                isPlaying = true;
                playPauseBtn.textContent = '⏸️';
            });
        }
    });

    stopBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({ action: "stopAudio" });
        isPlaying = false;
        playPauseBtn.textContent = '▶️';
        timelineSlider.value = 0;
    });

    prevBtn.addEventListener('click', () => {
        if (currentSegmentIndex > 0) {
            playSegment(currentSegmentIndex - 1);
        }
    });

    nextBtn.addEventListener('click', () => {
        if (currentSegmentIndex < audioSegments.length - 1) {
            playSegment(currentSegmentIndex + 1);
        }
    });

    timelineSlider.addEventListener('input', (e) => {
        chrome.runtime.sendMessage({ action: "getPlaybackState" }, (response) => {
            if (response && response.duration > 0) {
                const seekTime = (e.target.value / 100) * response.duration;
                chrome.runtime.sendMessage({
                    action: "seekTo",
                    time: seekTime
                });
            }
        });
    });

    volumeSlider.addEventListener('input', (e) => {
        const volume = e.target.value / 100;
        chrome.runtime.sendMessage({
            action: "setVolume",
            volume: volume
        });
        // Save volume preference
        chrome.storage.local.set({ audioVolume: volume });
    });

    function showStatus(msg, type) {
        statusMessage.textContent = msg;
        statusMessage.style.color = type === 'error' ? '#ff4444' : '#00ffcc';
    }

    // Test Button Handler
    if (testBrainRotBtn) {
        testBrainRotBtn.addEventListener('click', () => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs[0]) {
                    chrome.tabs.sendMessage(tabs[0].id, {
                        action: "activateBrainRot"
                    });
                }
            });
        });
    }

});
