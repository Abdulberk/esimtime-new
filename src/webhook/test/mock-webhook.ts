import axios from 'axios';
import crypto from 'crypto';

const WEBHOOK_SECRET = 'e237652b-3b02-462e-a7af-d4398a87b6f4'; 
const WEBHOOK_URL = 'https://2be6-31-155-149-255.ngrok-free.app/webhook/coinbase';

const createWebhookSignature = (payload: string) => {
  return crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(payload)
    .digest('hex');
};

const sendMockWebhook = async (chargeId: string, type: string) => {
  const payload = {
    id: `mock-event-${Date.now()}`,
    type,
    data: {
      id: chargeId,
      code: `mock-code-${chargeId}`,
      name: 'Test Payment',
      description: 'Test payment description',
      hosted_url: `https://commerce.coinbase.com/pay/${chargeId}`,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 3600000).toISOString(),
      metadata: {
        userId: '5', 
        amount: '50',
        type: 'crypto_top_up',
      },
      pricing: {
        local: {
          amount: '50',
          currency: 'USD',
        },
        crypto: {
          amount: '0.02',
          currency: 'ETH',
        },
      },
      payments: [],
      addresses: {
        ethereum: '0x89205A3A3b2A69De6Dbf7f01ED13B2108B2c43e7',
      },
      status: type === 'charge:confirmed' ? 'COMPLETED' : 'PENDING',
    },
  };

  const payloadString = JSON.stringify(payload);
  const signature = createWebhookSignature(payloadString);

  try {
    const response = await axios.post(WEBHOOK_URL, payload, {
      headers: {
        'Content-Type': 'application/json',
        'X-CC-Webhook-Signature': signature,
      },
    });
    console.log('Mock webhook sent:', response.status);
    return response.data;
  } catch (error) {
    console.error(
      'Error sending mock webhook:',
      error.response?.data || error.message,
    );
    throw error;
  }
};


const testWebhook = async () => {
  const chargeId = '3f4917bd-7075-4073-bf66-06895d9a75d1'; 


  await sendMockWebhook(chargeId, 'charge:created');
  await new Promise((resolve) => setTimeout(resolve, 1000));

  await sendMockWebhook(chargeId, 'charge:pending');
  await new Promise((resolve) => setTimeout(resolve, 1000));

  await sendMockWebhook(chargeId, 'charge:confirmed');
};

testWebhook();
