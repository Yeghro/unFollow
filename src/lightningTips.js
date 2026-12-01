import qrcode from "qrcode-generator";
import { showModal } from "./modal.js";

// SecureLightningPay class handles Lightning Network payments via the local server API
export class SecureLightningPay {
  // Constructor initializes payment configuration
  constructor(config) {
    // Base URL for API requests
    this.apiBaseUrl = config.apiBaseUrl || '';
    // Available tip amounts in sats
    this.tipAmounts = config.tipAmounts || [1000, 5000, 10000, 20000];
    this.amount = config.amount;
    this._pollRun = 0;

    // DOM elements for UI interaction
    this.targetElement = config.targetElement;
    this.qrCodeContainer = config.targetElement;
    this.showTipOptionsButton = config.showTipOptionsButton;
    this.tipAmountContainer = config.tipAmountContainer;
    this.openWalletButton = config.openWalletButton;

    if (!this.qrCodeContainer || !this.openWalletButton || !this.tipAmountContainer) {
      throw new Error('Required UI elements not provided');
    }

    // Initialize the UI elements
    this.initializeUI();
  }

  // Main payment flow methods:
  // 1. getInvoiceData: Gets invoice via server API
  // 2. createInvoice: Creates invoice via server API
  // 3. checkPayment: Monitors payment status via server API

  // Helper methods for UI handling:
  // - initializeUI: Sets up event listeners
  // - showTipOptions: Displays tip amount buttons
  // - handleTip: Processes tip amount selection
  // - displayInvoice: Shows invoice QR code
  // - renderQRCode: Generates QR code image

  async getInvoiceData() {
    return await this.createInvoice();
  }

  async createInvoice() {
    // Create invoice using the server API
    const requestBody = {
      amount: this.amount
    };

    const response = await fetch(`${this.apiBaseUrl}/api/create-invoice`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      throw new Error(`Failed to create invoice: ${response.status}`);
    }

    return await response.json();
  }

  async checkPayment(paymentIdentifier) {
    try {
      // Time-box each status request so a hung connection can't stall the poller
      const response = await fetch(`${this.apiBaseUrl}/api/check-payment/${paymentIdentifier}`, {
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) {
        throw new Error(`Failed to check payment status: ${response.status}`);
      }
      const data = await response.json();
      return { paid: data.paid };
    } catch (error) {
      console.error('Error checking payment:', error);
      throw error;
    }
  }

  initializeUI() {
    this.showTipOptionsButton.addEventListener('click', () => this.showTipOptions());
    this.tipAmountContainer.replaceChildren(...this.tipAmounts.map(amount => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tip-amount-button';
      button.dataset.amount = amount;
      button.textContent = `${amount} sats`;
      return button;
    }));
    this.tipAmountContainer.addEventListener('click', (e) => {
      if (e.target.classList.contains('tip-amount-button')) {
        this.handleTip(parseInt(e.target.dataset.amount));
      }
    });
  }

  showTipOptions() {
    this.tipAmountContainer.style.display = 'block';
    this.showTipOptionsButton.setAttribute('aria-expanded', 'true');
  }

  async handleTip(amount) {
    // Disable tip buttons while a request is in flight
    const buttons = this.tipAmountContainer.querySelectorAll('.tip-amount-button');
    buttons.forEach(btn => btn.disabled = true);

    try {
      this.amount = parseInt(amount, 10);
      if (isNaN(this.amount) || this.amount <= 0) {
        this.handleError('Invalid amount. Please try again.', amount);
        return;
      }
      const invoiceData = await this.getInvoiceData();
      this.cancelPaymentCheck(); // stop polling the previous invoice
      await this.displayInvoice(invoiceData);
    } catch (error) {
      this.handleError("Couldn't create the invoice. Please try again.", error);
    } finally {
      buttons.forEach(btn => btn.disabled = false);
    }
  }

  displayInvoice(invoiceData) {
    let paymentRequest;

    // Both LNbits and Coinos come back normalized from our server
    paymentRequest = invoiceData?.paymentRequest || invoiceData?.payment_request;

    if (paymentRequest) {
      this.renderQRCode(paymentRequest);
      this.showQRCodeContainer();
      if (this.openWalletButton) {
        this.openWalletButton.href = `lightning:${paymentRequest}`;
        this.openWalletButton.style.display = "block";
      } else {
        console.error('Open Wallet button not found');
      }

      // Start payment check
      if (invoiceData.paymentHash) {
        this.startPaymentCheck(invoiceData.paymentHash);
      }
    } else {
        throw new Error(`Invalid invoice data: ${JSON.stringify(invoiceData)}`);
    }
  }

  // Stop the active poller (if any) and invalidate its in-flight callbacks
  cancelPaymentCheck() {
    if (this._pollInterval) {
      clearInterval(this._pollInterval);
      this._pollInterval = null;
    }
    this._pollRun++;
  }

  startPaymentCheck(paymentHash) {
    // Cancel any previous poller to avoid stacking
    this.cancelPaymentCheck();
    // Generation token: results from superseded pollers are ignored
    const run = this._pollRun;
    let consecutiveErrors = 0;
    let inFlight = false;
    const deadline = Date.now() + 5 * 60 * 1000; // 5 minutes maximum, wall-clock
    const maxConsecutiveErrors = 3;

    const stop = () => {
      clearInterval(checkInterval);
      this._pollInterval = null;
    };

    const checkInterval = setInterval(async () => {
      if (Date.now() >= deadline) {
        stop();
        this.handleFailedPayment();
        return;
      }
      if (inFlight) return;
      inFlight = true;
      try {
        const { paid } = await this.checkPayment(paymentHash);
        if (run !== this._pollRun) return;
        consecutiveErrors = 0;

        if (paid) {
          stop();
          this.handleSuccessfulPayment();
        }
      } catch (error) {
        if (run !== this._pollRun) return;
        console.error('Error checking payment:', error);
        consecutiveErrors++;
        if (consecutiveErrors >= maxConsecutiveErrors) {
          stop();
          this.handleFailedPayment();
        }
      } finally {
        inFlight = false;
      }
    }, 5000);

    this._pollInterval = checkInterval;
  }

  handleSuccessfulPayment() {
    if (!this.qrCodeContainer || !this.openWalletButton || !this.tipAmountContainer) {
      console.error('UI elements not found');
      return;
    }

    showModal({ type: 'success', title: 'Payment received', message: 'Thank you for your tip.' });
    this.qrCodeContainer.style.display = 'none';
    this.openWalletButton.style.display = 'none';
    this.tipAmountContainer.style.display = 'none';
    this.showTipOptionsButton.setAttribute('aria-expanded', 'false');
  }

  handleFailedPayment() {
    console.error('Payment verification timeout or error');
    showModal({
      type: 'error',
      title: 'Payment not confirmed',
      message: 'Payment verification failed or timed out. Please try again.',
    });
  }

  renderQRCode(paymentRequest) {
    if (!this.qrCodeContainer) {
      console.error('QR code container not found');
      return;
    }

    // Generate QR code
    const qr = qrcode(0, 'L');
    qr.addData(paymentRequest);
    qr.make();

    // Create QR code image
    const qrImage = document.createElement('img');
    qrImage.src = qr.createDataURL(5);
    qrImage.alt = 'Lightning invoice QR code';
    this.qrCodeContainer.replaceChildren(qrImage);
  }

  showQRCodeContainer() {
    if (this.qrCodeContainer) {
      this.qrCodeContainer.style.display = 'block';
    }
  }

  handleError(message, error) {
    console.error(message, error);
    showModal({ type: 'error', title: 'Tip failed', message });
  }
}
