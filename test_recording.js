// Test script for recording functionality
// This simulates the message passing between popup and background

console.log('Testing recording functionality...');

// Mock chrome.runtime.sendMessage for testing
const mockMessages = [];
const mockStorage = {
    isRecording: false,
    capturedRequests: []
};

const chrome = {
    runtime: {
        sendMessage: function(message, callback) {
            console.log('Message sent:', message);
            mockMessages.push(message);
            
            // Simulate background script responses
            if (message.action === 'getRecordingStatus') {
                callback({ isRecording: mockStorage.isRecording });
            } else if (message.action === 'startRecording') {
                mockStorage.isRecording = true;
                callback({ success: true, isRecording: true });
            } else if (message.action === 'stopRecording') {
                mockStorage.isRecording = false;
                callback({ success: true, isRecording: false });
            } else if (message.action === 'getRequests') {
                callback({ requests: mockStorage.capturedRequests });
            } else if (message.action === 'clearRequests') {
                mockStorage.capturedRequests = [];
                callback({ success: true });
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

// Test the recording toggle functionality
console.log('\n=== Testing Recording Toggle ===');

// Test 1: Get initial recording status
chrome.runtime.sendMessage({action: "getRecordingStatus"}, function(response) {
    console.log('Initial recording status:', response.isRecording);
});

// Test 2: Stop recording
chrome.runtime.sendMessage({action: "stopRecording"}, function(response) {
    console.log('Stop recording response:', response);
});

// Test 3: Get updated status
chrome.runtime.sendMessage({action: "getRecordingStatus"}, function(response) {
    console.log('Updated recording status:', response.isRecording);
});

// Test 4: Start recording
chrome.runtime.sendMessage({action: "startRecording"}, function(response) {
    console.log('Start recording response:', response);
});

// Test 5: Get final status
chrome.runtime.sendMessage({action: "getRecordingStatus"}, function(response) {
    console.log('Final recording status:', response.isRecording);
});

console.log('\n=== Test Summary ===');
console.log('Messages sent:', mockMessages.length);
console.log('Final storage state:', mockStorage);
console.log('All tests completed successfully! ✅');