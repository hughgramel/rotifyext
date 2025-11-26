// Listen for messages from the popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "activateBrainRot") {
        enableBrainRot();
        if (request.audioDataUri) {
            playAudio(request.audioDataUri);
        }
    } else if (request.action === "playAudio") {
        if (request.audioDataUri) {
            playAudio(request.audioDataUri);
        }
        if (request.subtitleText) {
            showSubtitles(request.subtitleText);
        }
    } else if (request.action === "toggleSubtitles") {
        toggleSidebarSubtitles();
    } else if (request.action === "downloadTranscript") {
        console.log("[Rotify] Received downloadTranscript request from popup.");
        downloadTranscript();
    } else if (request.action === "getTranscript") {
        console.log("[Rotify] Received getTranscript request.");

        // 1. Click the transcript/captions tab
        // Try ID first, then text content
        const tabHeader = document.getElementById('transcriptTabHeader');
        if (tabHeader) {
            console.log("[Rotify] Clicking transcript tab header by ID...");
            tabHeader.click();
        } else {
            // Fallback: Look for "Captions" in the sidebar tabs
            console.log("[Rotify] ID not found. Searching for 'Captions' tab by text...");
            const allDivs = document.querySelectorAll('div, li, a, span'); // Broad search for the tab
            for (let el of allDivs) {
                if (el.innerText && el.innerText.trim() === "Captions" && el.offsetParent !== null) { // Visible only
                    console.log("[Rotify] Found 'Captions' element, clicking...", el);
                    el.click();
                    break;
                }
            }
        }

        // 2. Wait for transcript items to appear (give it a moment to load)
        // We'll try up to 8 seconds, checking every 500ms
        let attempts = 0;
        const maxAttempts = 16;
        let lastItemCount = 0;
        let stableCount = 0;

        const checkInterval = setInterval(() => {
            attempts++;
            const items = document.querySelectorAll('.index-event');

            // Check if the item count has stabilized (hasn't changed for 2 checks)
            if (items.length === lastItemCount && items.length > 0) {
                stableCount++;
            } else {
                stableCount = 0;
            }
            lastItemCount = items.length;

            // Return when either: count is stable for 2 checks, or we've maxed out attempts
            if (stableCount >= 2 || attempts >= maxAttempts) {
                clearInterval(checkInterval);
                const text = getTranscriptData();
                sendResponse({ transcript: text });
            }
        }, 500);

        return true; // Keep message channel open for async response
    } else if (request.action === "pauseVideo") {
        console.log("[Rotify] Received pauseVideo request.");
        // Try to find the video element
        const videos = document.querySelectorAll('video');
        videos.forEach(v => {
            if (!v.paused) {
                console.log("[Rotify] Pausing video:", v);
                v.pause();
            }
        });

        // Fallback: Click the pause button if custom controls are used
        const playBtn = document.getElementById('playButton');
        if (playBtn && playBtn.title === "Pause") {
            console.log("[Rotify] Clicking pause button...");
            playBtn.click();
        }
    }
});

let audio = null;

function playAudio(dataUri) {
    if (audio) {
        audio.pause();
        audio = null;
    }
    audio = new Audio(dataUri);
    audio.play().catch(e => console.error("Audio play failed:", e));

    // Remove subtitles when audio ends
    audio.onended = () => {
        const subs = document.getElementById('rotify-subtitles');
        if (subs) subs.remove();
    };
}

const VIDEO_MODES = [
    { name: "Minecraft Parkour", id: "n_Dv4JMiwK8" },
    { name: "Subway Surfers", id: "OYqBLPc01Dg" },
    { name: "Slime Cutting", id: "1dFTJUUk_fA" },
    { name: "Italian Brainrot", id: "lgox5KTyzdc" },
    { name: "1h Brainrot Memes", id: "9q6eL3iSATM" }
];

function showSubtitles(text) {
    // Remove existing
    const existing = document.getElementById('rotify-subtitles');
    if (existing) existing.remove();

    const container = document.createElement('div');
    container.id = 'rotify-subtitles';
    container.style.cssText = `
        position: fixed;
        bottom: 220px;
        right: 20px;
        width: 60%;
        max-height: 150px;
        overflow-y: auto;
        background: rgba(0, 0, 0, 0.85);
        color: #00ffcc;
        padding: 20px;
        border-radius: 10px;
        font-family: 'Inter', sans-serif;
        font-size: 18px;
        line-height: 1.5;
        z-index: 2147483647;
        border: 2px solid #00ffcc;
        box-shadow: 0 0 20px rgba(0, 255, 204, 0.3);
        transition: opacity 0.3s;
    `;

    container.textContent = text;
    document.body.appendChild(container);
}

function toggleSidebarSubtitles() {
    const sidebar = document.getElementById('rotify-sidebar');
    if (!sidebar) {
        console.log("[Rotify] Sidebar not active. Activate brain rot mode first.");
        return;
    }

    const existingSubtitles = document.getElementById('rotify-sidebar-subtitles');

    if (existingSubtitles) {
        // Remove subtitles
        existingSubtitles.remove();
    } else {
        // Create and show subtitles
        const subtitlesContainer = document.createElement('div');
        subtitlesContainer.id = 'rotify-sidebar-subtitles';
        subtitlesContainer.style.cssText = `
            position: absolute;
            bottom: 130px;
            left: 15px;
            right: 15px;
            background: rgba(0, 0, 0, 0.9);
            color: white;
            padding: 12px 15px;
            border-radius: 6px;
            font-family: 'Inter', sans-serif;
            font-size: 16px;
            line-height: 1.4;
            z-index: 2147483649;
            border: 2px solid #00ffcc;
            box-shadow: 0 0 15px rgba(0, 255, 204, 0.4);
            text-align: center;
            max-height: 100px;
            overflow-y: auto;
        `;

        // Sample subtitle text
        subtitlesContainer.textContent = "This is a sample subtitle. Brain rot mode activated! 🧠🎮 The quick brown fox jumps over the lazy dog.";

        sidebar.appendChild(subtitlesContainer);
    }
}

function enableBrainRot() {
    // Check if already injected
    if (document.getElementById('rotify-sidebar')) return;

    // Default width
    let currentWidthPercent = 35;

    // Create container
    const sidebar = document.createElement('div');
    sidebar.id = 'rotify-sidebar';
    sidebar.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: ${currentWidthPercent}vw;
        height: 100vh;
        z-index: 2147483647;
        background: black;
        border-right: 5px solid #ff0055;
        box-shadow: 10px 0 30px rgba(0,0,0,0.8);
        overflow: hidden;
    `;

    // Create iframe
    const iframe = document.createElement('iframe');
    // Added enablejsapi=1 to allow postMessage control
    iframe.src = "https://www.youtube.com/embed/n_Dv4JMiwK8?autoplay=1&controls=0&mute=1&loop=1&playlist=n_Dv4JMiwK8&enablejsapi=1";

    // Function to update iframe dimensions based on sidebar width
    function updateIframeDimensions() {
        const sidebarWidth = window.innerWidth * (currentWidthPercent / 100);
        const iframeHeight = sidebarWidth * (9 / 16); // 16:9 aspect ratio
        const scaleFactor = window.innerHeight / iframeHeight;

        iframe.style.height = `${iframeHeight}px`;
        iframe.style.transform = `scaleY(${scaleFactor})`;
    }

    // Calculate initial dimensions
    const sidebarWidth = window.innerWidth * (currentWidthPercent / 100);
    const iframeHeight = sidebarWidth * (9 / 16);
    const scaleFactor = window.innerHeight / iframeHeight;

    iframe.style.cssText = `
        width: 100%;
        height: ${iframeHeight}px;
        border: none;
        transform-origin: top left;
        transform: scaleY(${scaleFactor});
    `;

    iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";

    sidebar.appendChild(iframe);

    // --- Control Panel ---
    const controlsContainer = document.createElement('div');
    controlsContainer.style.cssText = `
        position: absolute;
        bottom: 0;
        left: 0;
        width: 100%;
        padding: 15px;
        background: linear-gradient(to top, rgba(0,0,0,0.9), rgba(0,0,0,0));
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-sizing: border-box;
        z-index: 2147483648;
    `;

    // Row 1: Mode Selector and Unmute Button (half-width each)
    const row1 = document.createElement('div');
    row1.style.cssText = `
        display: flex;
        gap: 10px;
        width: 100%;
    `;

    // 1. Mode Selector
    const modeSelect = document.createElement('select');
    modeSelect.id = 'rotify-mode-select';
    modeSelect.style.cssText = `
        background: rgba(0, 0, 0, 0.8);
        color: #00ffcc;
        border: 1px solid #00ffcc;
        padding: 8px;
        border-radius: 4px;
        font-family: sans-serif;
        font-weight: bold;
        cursor: pointer;
        flex: 1;
        outline: none;
    `;

    VIDEO_MODES.forEach(mode => {
        const option = document.createElement('option');
        option.value = mode.id;
        option.textContent = `📺 ${mode.name}`;
        modeSelect.appendChild(option);
    });

    modeSelect.addEventListener('change', (e) => {
        const newId = e.target.value;
        iframe.src = `https://www.youtube.com/embed/${newId}?autoplay=1&controls=0&mute=1&loop=1&playlist=${newId}&enablejsapi=1`;
    });

    // 2. Mute Toggle
    const muteBtn = document.createElement('button');
    muteBtn.textContent = "🔇 Unmute Audio";
    muteBtn.style.cssText = `
        background: #ff0055;
        color: white;
        border: none;
        padding: 10px;
        border-radius: 4px;
        cursor: pointer;
        font-weight: bold;
        font-family: sans-serif;
        flex: 1;
        transition: background 0.2s;
    `;

    muteBtn.onmouseover = () => muteBtn.style.background = '#ff3377';
    muteBtn.onmouseout = () => muteBtn.style.background = '#ff0055';

    let isMuted = true;
    muteBtn.onclick = () => {
        if (isMuted) {
            iframe.contentWindow.postMessage('{"event":"command","func":"unMute","args":""}', '*');
            muteBtn.textContent = "🔊 Mute Audio";
            muteBtn.style.background = '#00ffcc';
            muteBtn.style.color = 'black';
            isMuted = false;
        } else {
            iframe.contentWindow.postMessage('{"event":"command","func":"mute","args":""}', '*');
            muteBtn.textContent = "🔇 Unmute Audio";
            muteBtn.style.background = '#ff0055';
            muteBtn.style.color = 'white';
            isMuted = true;
        }
    };

    row1.appendChild(modeSelect);
    row1.appendChild(muteBtn);

    // Row 2: Width Selector (compact dropdown)
    const widthSelect = document.createElement('select');
    widthSelect.style.cssText = `
        background: rgba(0, 0, 0, 0.8);
        color: #00ffcc;
        border: 1px solid #00ffcc;
        padding: 6px;
        border-radius: 4px;
        font-family: sans-serif;
        font-size: 11px;
        font-weight: bold;
        cursor: pointer;
        width: 100%;
        outline: none;
    `;

    // Width options from 20% to 70%
    const widthOptions = [20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70];
    widthOptions.forEach(width => {
        const option = document.createElement('option');
        option.value = width;
        option.textContent = `Width: ${width}%`;
        if (width === currentWidthPercent) {
            option.selected = true;
        }
        widthSelect.appendChild(option);
    });

    widthSelect.addEventListener('change', (e) => {
        currentWidthPercent = parseInt(e.target.value);
        sidebar.style.width = `${currentWidthPercent}vw`;
        updateIframeDimensions();
    });

    // 3. Close Button (Top Right, separate from bottom panel)
    const closeBtn = document.createElement('button');
    closeBtn.innerHTML = "×";
    closeBtn.style.cssText = `
        position: absolute;
        top: 10px;
        right: 10px;
        z-index: 2147483649;
        background: rgba(0, 0, 0, 0.5);
        color: white;
        border: 1px solid rgba(255, 255, 255, 0.3);
        width: 30px;
        height: 30px;
        border-radius: 50%;
        cursor: pointer;
        font-weight: bold;
        font-size: 20px;
        line-height: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: all 0.2s;
    `;

    closeBtn.onmouseover = () => {
        closeBtn.style.background = '#ff0055';
        closeBtn.style.border = '1px solid #ff0055';
    };
    closeBtn.onmouseout = () => {
        closeBtn.style.background = 'rgba(0, 0, 0, 0.5)';
        closeBtn.style.border = '1px solid rgba(255, 255, 255, 0.3)';
    };

    closeBtn.onclick = () => {
        sidebar.remove();
        // Also remove subtitles if they exist
        const subs = document.getElementById('rotify-subtitles');
        if (subs) subs.remove();
    };

    // Assemble
    controlsContainer.appendChild(row1);
    controlsContainer.appendChild(widthSelect);
    sidebar.appendChild(controlsContainer);
    sidebar.appendChild(closeBtn);

    document.body.appendChild(sidebar);

    // Handle window resize to update scale
    window.addEventListener('resize', () => {
        updateIframeDimensions();
    });
}

// Panopto Integration
if (window.location.hostname.includes("panopto")) {
    console.log("[Rotify] Panopto site detected.");
    const observer = new MutationObserver((mutations) => {
        const transcriptPane = document.getElementById('transcriptTabPane');
        const targetHeader = document.querySelector('.css-1oqljj7');

        if (transcriptPane) console.log("[Rotify] Transcript pane found.");
        if (targetHeader) console.log("[Rotify] Target header found.");

        const existingControls = document.getElementById('rotify-panopto-controls');
        if (existingControls) {
            console.log("[Rotify] Controls already exist in DOM.");
            // Optional: Check if it's actually visible or attached to the right place
            if (!document.body.contains(existingControls)) {
                console.log("[Rotify] Controls exist but not in body? Re-injecting...");
                existingControls.remove();
                injectPanoptoControls(targetHeader);
            }
        }

        if (transcriptPane && targetHeader && !existingControls) {
            console.log("[Rotify] Injecting controls...");
            injectPanoptoControls(targetHeader);
        }
    });

    observer.observe(document.body, { childList: true, subtree: true });
}

function injectPanoptoControls(targetContainer) {
    console.log("[Rotify] Controls injected.");
    const container = document.createElement('div');
    container.id = 'rotify-panopto-controls';
    container.style.display = 'inline-flex';
    container.style.gap = '10px';
    container.style.marginLeft = '10px';

    // Download Button
    const downloadBtn = document.createElement('button');
    downloadBtn.textContent = '⬇️ Download Transcript';
    downloadBtn.style.cssText = `
        background: #ff0055;
        color: white;
        border: none;
        padding: 5px 10px;
        border-radius: 4px;
        cursor: pointer;
        font-weight: bold;
        font-size: 12px;
    `;
    downloadBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        downloadTranscript();
    };

    // Copy Button
    const copyBtn = document.createElement('button');
    copyBtn.textContent = '📋 Copy';
    copyBtn.style.cssText = `
        background: #00ffcc;
        color: black;
        border: none;
        padding: 5px 10px;
        border-radius: 4px;
        cursor: pointer;
        font-weight: bold;
        font-size: 12px;
    `;
    copyBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        copyTranscript();
    };

    container.appendChild(downloadBtn);
    container.appendChild(copyBtn);

    // Append to the target class element
    targetContainer.appendChild(container);
}

function getTranscriptData() {
    const items = document.querySelectorAll('.index-event');
    console.log(`[Rotify] Found ${items.length} transcript items.`);
    let text = "";

    items.forEach(item => {
        // Extract timestamp and text. Structure varies, usually has a time span and text span/div.
        // Assuming simple text content for now based on typical list items.
        // We might need to refine selectors based on specific DOM, but innerText usually captures it well.
        const time = item.querySelector('.event-time')?.innerText || "";
        const content = item.querySelector('.event-text')?.innerText || item.innerText.replace(time, '').trim();

        if (content) {
            text += `[${time}] ${content}\n`;
        }
    });
    return text;
}

function downloadTranscript() {
    const text = getTranscriptData();
    if (!text) {
        alert('No transcript found!');
        return;
    }

    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'panopto_transcript.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function copyTranscript() {
    const text = getTranscriptData();
    if (!text) {
        alert('No transcript found!');
        return;
    }

    navigator.clipboard.writeText(text).then(() => {
        alert('Transcript copied to clipboard!');
    }).catch(err => {
        console.error('Failed to copy: ', err);
    });
}
