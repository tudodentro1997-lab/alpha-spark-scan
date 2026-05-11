
import axios from 'axios';

async function testGoogleLogin() {
    const API_URL = 'http://localhost:3001/api/auth/google';
    
    const payload = {
        uid: 'test-uid-123',
        email: 'test@example.com',
        name: 'Test User',
        photo: 'https://example.com/photo.jpg'
    };

    console.log('--- Testing Backend Google Login Endpoint ---');
    console.log('Payload:', JSON.stringify(payload, null, 2));

    try {
        const response = await axios.post(API_URL, payload);
        console.log('Status:', response.status);
        console.log('Response:', JSON.stringify(response.data, null, 2));
    } catch (error) {
        console.error('Error:', error.response?.status, error.response?.data || error.message);
    }
}

testGoogleLogin();
