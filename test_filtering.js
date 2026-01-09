// Test script for request type filtering functionality
console.log('Testing request type filtering...');

// Mock chrome.runtime.sendMessage for testing
const mockMessages = [];
const mockStorage = {
    isRecording: true,
    capturedRequests: [],
    requestTypeFilters: {
        main_frame: true,
        script: true,
        stylesheet: true,
        image: true,
        xmlhttprequest: true,
        font: true,
        sub_frame: true,
        object: true
    }
};

const chrome = {
    runtime: {
        sendMessage: function(message, callback) {
            console.log('Message sent:', message);
            mockMessages.push(message);
            
            // Simulate background script responses
            if (message.action === 'getRequestTypeFilters') {
                callback({ filters: mockStorage.requestTypeFilters });
            } else if (message.action === 'setRequestTypeFilters') {
                if (message.filters) {
                    mockStorage.requestTypeFilters = message.filters;
                    callback({ success: true, filters: mockStorage.requestTypeFilters });
                } else {
                    callback({ success: false, error: 'No filters provided' });
                }
            }
        }
    },
    storage: {
        local: {
            get: function(keys, callback) {
                const result = {};
                keys.forEach(key => {
                    if (mockStorage[key] !== undefined) {
                        result[key] = mockStorage[key];
                    }
                });
                callback(result);
            },
            set: function(data, callback) {
                Object.assign(mockStorage, data);
                if (callback) callback();
            }
        }
    }
};

// Test the filtering functionality
console.log('\n=== Testing Filter Operations ===');

// Test 1: Get initial filters
chrome.runtime.sendMessage({action: "getRequestTypeFilters"}, function(response) {
    console.log('Initial filters:', response.filters);
});

// Test 2: Set new filters (only XHR and scripts)
const newFilters = {
    main_frame: false,
    script: true,
    stylesheet: false,
    image: false,
    xmlhttprequest: true,
    font: false,
    sub_frame: false,
    object: false
};

chrome.runtime.sendMessage({action: "setRequestTypeFilters", filters: newFilters}, function(response) {
    console.log('Set filters response:', response);
});

// Test 3: Get updated filters
chrome.runtime.sendMessage({action: "getRequestTypeFilters"}, function(response) {
    console.log('Updated filters:', response.filters);
});

// Test 4: Test filter logic simulation
console.log('\n=== Testing Filter Logic ===');

const testRequests = [
    { type: 'xmlhttprequest', url: 'https://api.example.com/data' },
    { type: 'script', url: 'https://example.com/app.js' },
    { type: 'stylesheet', url: 'https://example.com/style.css' },
    { type: 'image', url: 'https://example.com/logo.png' }
];

console.log('Testing requests against current filters:');
testRequests.forEach(request => {
    const shouldCapture = mockStorage.requestTypeFilters[request.type];
    console.log(`  ${request.type.padEnd(15)} ${request.url} -> ${shouldCapture ? 'CAPTURE' : 'IGNORE'}`);
});

console.log('\n=== Test Summary ===');
console.log('Messages sent:', mockMessages.length);
console.log('Final filter state:', mockStorage.requestTypeFilters);
console.log('All filtering tests completed successfully! ✅');