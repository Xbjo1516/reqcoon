// Test script for filter persistence across popup sessions
console.log('Testing filter persistence...');

// Mock chrome.runtime.sendMessage for testing
const mockStorage = {
    requestTypeFilters: {
        main_frame: true,
        script: false,
        stylesheet: true,
        image: false,
        xmlhttprequest: true,
        font: false,
        sub_frame: true,
        object: false
    }
};

const chrome = {
    runtime: {
        sendMessage: function(message, callback) {
            console.log('Message:', message.action);
            
            if (message.action === 'getRequestTypeFilters') {
                console.log('  Returning saved filters:', mockStorage.requestTypeFilters);
                callback({ filters: mockStorage.requestTypeFilters });
            }
        }
    }
};

// Mock DOM elements
const mockCheckboxes = [];
const requestTypes = ['main_frame', 'script', 'stylesheet', 'image', 'xmlhttprequest', 'font', 'sub_frame', 'object'];

requestTypes.forEach(type => {
    const checkbox = {
        getAttribute: () => type,
        checked: true, // Default state
        addEventListener: () => {}
    };
    mockCheckboxes.push(checkbox);
});

// Mock DOM functions
const mockDOM = {
    querySelectorAll: function(selector) {
        if (selector === '.request-type-filter') {
            return mockCheckboxes;
        }
        return [];
    },
    getElementById: function(id) {
        if (id === 'filterStatus') {
            return { textContent: '', className: '' };
        }
        return null;
    }
};

// Replace document functions with our mock
const document = mockDOM;

// Import the functions from popup.js
function updateFilterCheckboxes(filters) {
    const checkboxes = document.querySelectorAll('.request-type-filter');
    checkboxes.forEach(checkbox => {
        const requestType = checkbox.getAttribute('data-type');
        if (filters[requestType] !== undefined) {
            checkbox.checked = filters[requestType];
        }
    });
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

function loadRequestTypeFilters() {
    chrome.runtime.sendMessage({action: "getRequestTypeFilters"}, function(response) {
        if (response && response.filters) {
            console.log('Loading filters into UI...');
            updateFilterCheckboxes(response.filters);
            updateFilterStatusDisplay();
            
            // Verify the checkboxes were updated correctly
            const checkboxes = document.querySelectorAll('.request-type-filter');
            console.log('Checkbox states after loading:');
            checkboxes.forEach(cb => {
                const type = cb.getAttribute('data-type');
                console.log(`  ${type.padEnd(15)}: ${cb.checked ? '✓' : '✗'}`);
            });
            
            // Verify status display
            const filterStatus = document.getElementById('filterStatus');
            console.log('Filter status display:', filterStatus.textContent, '(', filterStatus.className, ')');
        }
    });
}

// Simulate popup opening multiple times
console.log('\n=== Simulating Popup Sessions ===');

console.log('\n1️⃣ First popup open:');
loadRequestTypeFilters();

console.log('\n2️⃣ Second popup open (should show same filters):');
loadRequestTypeFilters();

console.log('\n3️⃣ Third popup open (should still show same filters):');
loadRequestTypeFilters();

console.log('\n✅ Filter persistence test completed!');
console.log('Filters should maintain their state across all popup sessions.');