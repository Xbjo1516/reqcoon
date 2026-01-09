let hasRequests = false;
let isRecording = false;


// popup.js - Request Monitor UI
console.log("Request Monitor Extension loaded!");

// DOM elements
document.getElementById('recordingButton').addEventListener('click', function () {
    toggleRecording();
});

// Filter controls
document.getElementById('filterToggle').addEventListener('click', function (e) {
    e.preventDefault();
    showFilterDialog();
});

// Analyze button
document.getElementById('analyzeButton').addEventListener('click', function () {
    if (this.disabled) return;
    analyzeRequests();
});


document.getElementById('selectAllButton').addEventListener('click', function () {
    selectAllRequestTypes();
    autoSaveFilters();
});

document.getElementById('selectNoneButton').addEventListener('click', function () {
    selectNoneRequestTypes();
    autoSaveFilters();
});

// Add event listeners to all filter checkboxes for auto-save
document.querySelectorAll('.request-type-filter').forEach(checkbox => {
    checkbox.addEventListener('change', autoSaveFilters);
});

// document.getElementById('clearButton').addEventListener('click', function() {
//     chrome.runtime.sendMessage({action: "clearRequests"}, function(response) {
//         if (response.success) {
//             updateRequestList([]);
//             console.log('Requests cleared!');
//         }
//     });
// });

document.getElementById('refreshIcon').addEventListener('click', function () {
    // First, reload the current webpage
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
        if (tabs && tabs.length > 0) {
            chrome.tabs.reload(tabs[0].id, {}, function () {
                console.log('Webpage reloaded successfully');

                // Then clear the current requests and refresh the list
                chrome.runtime.sendMessage({ action: "clearRequests" }, function (response) {
                    if (response.success) {
                        updateRequestList([]);
                        console.log('Requests cleared and webpage reloaded!');
                    }
                });
            });
        }
    });
});

// Load requests, recording status, and filters when popup opens
loadRequests();
loadRecordingStatus();
loadRequestTypeFilters();

// Initialize UI with default stopped state
updateRecordingUI(false);

function loadRequests() {
    chrome.runtime.sendMessage({ action: "getRequests" }, function (response) {
        if (response && response.requests) {
            updateRequestList(response.requests);
        } else {
            updateRequestList([]);
        }
    });
}

function updateAnalyzeButtonState() {
    console.log("hasRequests:", hasRequests, "isRecording:", isRecording);
    const analyzeButton = document.getElementById('analyzeButton');
    analyzeButton.disabled = !(hasRequests && !isRecording);

    // กดได้เฉพาะ: มีข้อมูล AND ไม่ได้อัดอยู่
    if (hasRequests && !isRecording) {
        analyzeButton.disabled = false;
    } else {
        analyzeButton.disabled = true;
    }
}

function updateRequestList(requests) {
    const requestsList = document.getElementById('requestsList');
    const noRequests = document.getElementById('noRequests');

    requestsList.innerHTML = '';

    if (!requests || requests.length === 0) {
        noRequests.style.display = 'block';
        hasRequests = false;
        updateAnalyzeButtonState();
        return;
    }

    noRequests.style.display = 'none';
    hasRequests = true;
    updateAnalyzeButtonState();

    // Sort by timestamp (newest first)
    requests.sort((a, b) => b.timeStamp - a.timeStamp);

    requests.forEach(request => {
        const requestElement = document.createElement('div');
        requestElement.className = 'request-item';

        const methodClass = `request-method method-${request.method.toLowerCase()}`;
        const time = new Date(request.timeStamp).toLocaleTimeString();

        requestElement.innerHTML = `
            <div>
                <span class="${methodClass}">${request.method}</span>
                <span class="request-url">${request.url}</span>
            </div>
            <div class="request-meta">
                Type: ${request.type} | ${time}
            </div>
        `;

        requestsList.appendChild(requestElement);
    });
}

// Recording control functions
function toggleRecording() {
    chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
        if (!tabs[0]?.id) return;

        const tabId = tabs[0].id;

        chrome.runtime.sendMessage(
            { action: "getRecordingStatus" },
            response => {
                if (!response || response.isRecording === undefined) return;

                if (response.isRecording) {
                    // STOP
                    chrome.runtime.sendMessage(
                        { action: "stopRecording" },
                        res => {
                            if (res?.success) {
                                updateRecordingUI(false);
                                console.log("Recording stopped");
                            }
                        }
                    );
                } else {
                    // START (🔥 ส่ง tabId)
                    chrome.runtime.sendMessage(
                        { action: "startRecording", tabId },
                        res => {
                            if (res?.success) {
                                updateRecordingUI(true);
                                console.log("Recording started");
                            }
                        }
                    );
                }
            }
        );
    });
}

function loadRecordingStatus() {
    chrome.runtime.sendMessage({ action: "getRecordingStatus" }, function (response) {
        if (response && response.isRecording !== undefined) {
            updateRecordingUI(response.isRecording);
        }
    });
}

function updateRecordingUI(recording) {
    const recordingButton = document.getElementById('recordingButton');

    isRecording = recording;

    if (recording) {
        recordingButton.textContent = 'Stop Recording';
        recordingButton.className = 'recording-on';
    } else {
        recordingButton.textContent = 'Start Recording';
        recordingButton.className = '';
    }

    updateAnalyzeButtonState();
}

// Request type filter functions
function loadRequestTypeFilters() {
    chrome.runtime.sendMessage({ action: "getFilters" }, function (response) {
        if (response && response.filters) {
            updateFilterCheckboxes(response.filters);
            updateFilterStatusDisplay(); // Update status after loading filters
        }
    });
}

function updateFilterCheckboxes(filters) {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    checkboxes.forEach(checkbox => {
        const requestType = checkbox.getAttribute('data-type');
        if (filters[requestType] !== undefined) {
            checkbox.checked = filters[requestType];
        }
    });
}

function selectAllRequestTypes() {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    checkboxes.forEach(checkbox => {
        checkbox.checked = true;
    });
}

function selectNoneRequestTypes() {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    checkboxes.forEach(checkbox => {
        checkbox.checked = false;
    });
}

function autoSaveFilters() {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    const filters = {};

    checkboxes.forEach(checkbox => {
        const requestType = checkbox.getAttribute('data-type');
        filters[requestType] = checkbox.checked;
    });

    chrome.runtime.sendMessage(
        { action: "setFilters", filters },
        function (response) {
            if (response.success) {
                console.log('Filters auto-saved successfully');
                updateFilterStatusDisplay();

                // Show brief visual feedback
                const filterToggle = document.getElementById('filterToggle');
                const originalText = filterToggle.textContent;
                filterToggle.textContent = '[Filter] Saved!';
                setTimeout(() => {
                    filterToggle.textContent = originalText;
                }, 1000);
            }
        });
}

function toggleFilterPanel() {
    const filterPanel = document.getElementById('filterPanel');
    const filterToggle = document.getElementById('filterToggle');

    if (filterPanel.classList.contains('collapsed')) {
        filterPanel.classList.remove('collapsed');
        filterToggle.textContent = '[Filter] Hide';
    } else {
        filterPanel.classList.add('collapsed');
        filterToggle.textContent = '[Filter] Show';
    }
}

function updateFilterStatusDisplay() {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    const checkedCount = Array.from(checkboxes).filter(cb => cb.checked).length;
    const filterStatus = document.getElementById('filterStatus');

    if (checkedCount === checkboxes.length) {
        filterStatus.textContent = 'All Types';
        filterStatus.className = 'filter-badge';
    } else if (checkedCount === 0) {
        filterStatus.textContent = 'No Types';
        filterStatus.className = 'filter-badge empty';
    } else {
        filterStatus.textContent = checkedCount + ' Types';
        filterStatus.className = 'filter-badge partial';
    }
}

// Auto-refresh every 2 seconds when popup is open
const refreshInterval = setInterval(loadRequests, 2000);

// Clean up when popup closes
window.addEventListener('unload', function () {
    clearInterval(refreshInterval);
});

// Analyze requests functionality
function analyzeRequests() {
    chrome.runtime.sendMessage({ action: "getRequests" }, function (response) {
        if (response && response.requests && response.requests.length > 0) {
            const analysis = analyzeRequestData(response.requests);

            // ✅ ส่ง requests เข้าไปด้วย
            openAnalysisInNewTab(analysis, response.requests);
        } else {
            alert('No requests to analyze.');
        }
    });
}

function analyzeRequestData(requests) {
    const analysis = {
        totalRequests: requests.length,
        byMethod: {},
        byType: {},
        byDomain: {},
        earliestTime: new Date(requests[requests.length - 1].timeStamp),
        latestTime: new Date(requests[0].timeStamp),
        uniqueUrls: new Set()
    };

    requests.forEach(request => {
        // Count by method
        analysis.byMethod[request.method] = (analysis.byMethod[request.method] || 0) + 1;

        // Count by type
        analysis.byType[request.type] = (analysis.byType[request.type] || 0) + 1;

        // Count by domain
        try {
            const domain = new URL(request.url).hostname;
            analysis.byDomain[domain] = (analysis.byDomain[domain] || 0) + 1;
        } catch (e) {
            analysis.byDomain['invalid_url'] = (analysis.byDomain['invalid_url'] || 0) + 1;
        }

        // Track unique URLs
        analysis.uniqueUrls.add(request.url);
    });

    analysis.uniqueUrlCount = analysis.uniqueUrls.size;
    analysis.durationSeconds = Math.abs(Math.round((analysis.latestTime - analysis.earliestTime) / 1000));

    return analysis;
}

function openAnalysisInNewTab(analysis, requests) {
    const params = new URLSearchParams();

    params.append('totalRequests', analysis.totalRequests);
    params.append('uniqueUrlCount', analysis.uniqueUrlCount);
    params.append('durationSeconds', analysis.durationSeconds);
    params.append('byMethod', JSON.stringify(analysis.byMethod));
    params.append('byType', JSON.stringify(analysis.byType));
    params.append('byDomain', JSON.stringify(analysis.byDomain));

    // ✅ ส่ง request จริงไป analysis
    params.append('requests', JSON.stringify(requests));

    const analysisUrl = chrome.runtime.getURL(
        `popup/analysis.html?${params.toString()}`
    );

    chrome.tabs.create({ url: analysisUrl });
}


// Filter dialog functions
function showFilterDialog() {
    const dialog = document.getElementById('filterDialog');

    // Load current filter states into the dialog
    loadRequestTypeFilters();

    dialog.showModal();
}

function closeFilterDialog() {
    const dialog = document.getElementById('filterDialog');

    // Save any changes made in the dialog
    autoSaveFilters();

    dialog.close();
}

// Close dialog when clicking on backdrop
document.getElementById('filterDialog').addEventListener('click', function (event) {
    const dialog = document.getElementById('filterDialog');
    const rect = dialog.getBoundingClientRect();
    const isInDialog = (rect.top <= event.clientY && event.clientY <= rect.top + rect.height
        && rect.left <= event.clientX && event.clientX <= rect.left + rect.width);

    if (!isInDialog) {
        closeFilterDialog();
    }
});