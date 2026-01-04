from flask import Flask, request, jsonify
from flask_cors import CORS
import yfinance as yf
import traceback

app = Flask(__name__)
CORS(app)  # Enable CORS for all routes

@app.route('/api/rate', methods=['GET'])
def get_rate():
    try:
        # Fetch USD to TWD rate
        # Yahoo Finance ticker for USD/TWD is "TWD=X" or "USDTWD=X"
        ticker = "USDTWD=X"
        data = yf.Ticker(ticker)
        # Getting valid fast data is sometimes tricky, let's try history
        hist = data.history(period="1d")
        if not hist.empty:
            rate = hist['Close'].iloc[-1]
            return jsonify({"rate": rate, "currency": "TWD"})
        return jsonify({"error": "Unable to fetch rate"}), 404
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

@app.route('/api/health', methods=['GET'])
def health_check():
    return jsonify({"status": "ok", "message": "Server is running"})

@app.route('/api/price', methods=['POST'])
def get_price():
    try:
        req_data = request.json
        raw_ticker = req_data.get("ticker", "").strip().upper()
        asset_type = req_data.get("type", "")

        if not raw_ticker:
             return jsonify({"error": "Ticker required"}), 400

        # Ticker Logic
        ticker = raw_ticker
        
        # Auto-append suffix for Taiwan stocks (4 digits)
        # We try .TW first, then .TWO if needed, but for simplicity let's stick to .TW for 4 digits unless specified
        # If user explicitly typed 2330.TWO, we respect it. 
        # If user typed 2330, and type is tw_stock -> 2330.TW
        
        if asset_type == 'tw_stock' and raw_ticker.isdigit() and len(raw_ticker) == 4:
            ticker = f"{raw_ticker}.TW"
        
        # Fetch Data
        stock = yf.Ticker(ticker)
        
        # Try finding current price
        # info is slow, history is faster
        price = None
        currency = "USD"
        
        # 1. Try history (Fastest/Reliable for price)
        hist = stock.history(period="1d")
        if not hist.empty:
            price = hist['Close'].iloc[-1]
        
        # 2. Try info (For currency metadata) check if needed?
        # yfinance often infers currency. For .TW it is TWD. For US it is USD.
        # Let's verify currency via info if we want to be strict, but getting price is priority.
        # We can infer currency from suffix:
        if ticker.endswith('.TW') or ticker.endswith('.TWO'):
            currency = 'TWD'
        else:
            currency = 'USD' # Default assumption for others

        if price is None:
             return jsonify({"error": f"Unable to fetch price for {ticker}"}), 404

        return jsonify({
            "ticker": ticker,
            "price": price,
            "currency": currency
        })

    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    print("Starting server on port 5000...")
    app.run(port=5000, debug=True)
