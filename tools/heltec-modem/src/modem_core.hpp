// SHTF OS - (c) 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
// SHTF radio modem core: protocol v1. Portable C++11, no Arduino dependencies, so it is tested on a PC.
// Must match src/lib-modem.js and test/modem/shtf_modem.py byte for byte. See test/modem/README.md.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <math.h>

namespace shtf {

static const uint8_t PROTO = 1, FW_MAJOR = 0, FW_MINOR = 3, FW_PATCH = 0, BOARD_HELTEC_V3 = 1;
static const size_t MAX_PAYLOAD = 256, MAX_FRAME = 255;
enum Cmd : uint8_t { C_HELLO = 1, C_CONFIG = 2, C_TX = 3, C_STATUS = 4, C_RX_ON = 5 };
enum Rsp : uint8_t { RSP_OK = 0x80, RSP_HELLO_ACK = 0x81, RSP_CONFIG_OK = 0x82, RSP_TX_DONE = 0x83, RSP_TX_REFUSED = 0x84, RSP_STATUS = 0x85, RSP_ERROR = 0x8F, RSP_RX = 0x90, RSP_TEST = 0x91 };
enum Err : uint8_t { E_UNKNOWN = 1, E_LENGTH = 2, E_RADIO = 3, E_FREQ = 4, E_RANGE = 5, E_SYNC = 6 };
enum Refused : uint8_t { X_DUTY = 1, X_SIZE = 2, X_NOT_CONFIGURED = 3, X_BUSY = 4 };

struct Config { uint32_t freqKHz; uint8_t bw, sf, cr; int8_t power; uint8_t sync, preamble; uint16_t duty; bool noDuty = false; };   // noDuty: the host asked to skip the rest between packets (protocol flag, bit 15 of the duty field)

inline uint16_t crc16(const uint8_t* b, size_t n) {
  uint16_t c = 0xFFFF;
  for (size_t i = 0; i < n; i++) { c ^= (uint16_t)b[i] << 8; for (int k = 0; k < 8; k++) c = (c & 0x8000) ? (uint16_t)((c << 1) ^ 0x1021) : (uint16_t)(c << 1); }
  return c;
}
static const float BW_KHZ[4] = { 62.5f, 125.0f, 250.0f, 500.0f };
struct Band { uint32_t lo, hi; uint16_t cap; };
static const uint16_t CAP_REGION_US = 16;   // caps bit: the firmware is the 902-928 MHz (North America) build. Absent = the 868 MHz (UK/EU) build.
static const Band BANDS_EU[3] = { { 868000, 868600, 10 }, { 868700, 869200, 1 }, { 869400, 869650, 100 } };
static const Band BANDS_US[1] = { { 902000, 928000, 1000 } };   // no duty-cycle limit in the band; 14 dBm is still the ceiling

inline const Band* bandOf(uint32_t f, uint8_t bw, bool us = false) {
  if (bw > 3) return nullptr;
  double half = BW_KHZ[bw] / 2.0;
  const Band* bands = us ? BANDS_US : BANDS_EU; const int n = us ? 1 : 3;
  for (int i = 0; i < n; i++) if ((double)f - half >= bands[i].lo && (double)f + half <= bands[i].hi) return &bands[i];
  return nullptr;
}
// 0 = fine (duty is clamped in place), else an Err code.
inline uint8_t checkConfig(Config& c, bool us = false) {
  if (c.bw > 3) return E_RANGE;
  const Band* b = bandOf(c.freqKHz, c.bw, us); if (!b) return E_FREQ;
  if (c.sf < 7 || c.sf > 12 || c.cr < 5 || c.cr > 8 || c.power < 2 || c.power > 14 || c.preamble < 6 || c.preamble > 32 || c.duty < 1 || c.duty > 1000) return E_RANGE;
  if (c.sync == 0x12 || c.sync == 0x34 || c.sync == 0x2B) return E_SYNC;
  if (c.duty > b->cap) c.duty = b->cap;
  return 0;
}
inline uint32_t airtimeMs(const Config& c, size_t len) {   // rounded to the nearest millisecond; the test allows 1 ms
  double bw = BW_KHZ[c.bw] * 1000.0, tsym = pow(2.0, c.sf) / bw * 1000.0;
  int de = (c.sf >= 11 && BW_KHZ[c.bw] <= 125.0f) ? 1 : 0, cr = c.cr - 4;
  double q = ceil((8.0 * len - 4.0 * c.sf + 28.0 + 16.0) / (4.0 * (c.sf - 2 * de))) * (cr + 4); if (q < 0) q = 0;
  return (uint32_t)((c.preamble + 4.25 + 8 + q) * tsym + 0.5);
}
inline uint32_t restMs(uint32_t air, uint16_t duty) { return (uint32_t)(((uint64_t)air * (1000 - duty) + duty - 1) / duty); }

// Everything the modem needs from the hardware.
struct Radio {
  virtual ~Radio() {}
  virtual bool configure(const Config& c) = 0;                        // true on success
  virtual bool transmit(const uint8_t* d, size_t n) = 0;              // blocks until sent
  virtual void listen() = 0;                                          // (re)enter receive
  virtual bool receive(uint8_t* d, size_t& n, float& rssi, float& snr) = 0;   // true if a good packet is waiting
};
struct Sink { virtual ~Sink() {} virtual void write(const uint8_t* d, size_t n) = 0; };

class Modem {
 public:
  Modem(Radio& r, Sink& s, uint16_t caps) : radio_(r), out_(s), caps_(caps) {}
  void feed(uint8_t x) {   // one byte from the host
    if (x == 0xC0) { finish(); n_ = 0; esc_ = false; over_ = false; return; }
    if (over_) return;
    if (esc_) { esc_ = false; if (x == 0xDC) x = 0xC0; else if (x == 0xDD) x = 0xDB; else { over_ = true; badIn_++; return; } }
    else if (x == 0xDB) { esc_ = true; return; }
    if (n_ >= sizeof(in_)) { over_ = true; badIn_++; return; }
    in_[n_++] = x;
  }
  void poll(uint32_t now) {   // call often
    now_ = now;
    if (!rxOn_ || !configured_) return;
    uint8_t d[MAX_FRAME + 4]; size_t n = 0; float rssi = 0, snr = 0;
    while (radio_.receive(d + 3, n, rssi, snr)) {
      if (n == 0 || n > MAX_FRAME) { rxBad_++; continue; }
      int r = (int)lroundf(rssi * 10.0f), s = (int)lroundf(snr * 4.0f);
      if (r < -32768) { r = -32768; }
      if (r > 32767) { r = 32767; }
      if (s < -128) { s = -128; }
      if (s > 127) { s = 127; }
      d[0] = (uint8_t)(r >> 8); d[1] = (uint8_t)r; d[2] = (uint8_t)(int8_t)s;
      rxCount_++; lastRssi_ = rssi; lastSnr_ = snr; lastRxLen_ = (uint16_t)n; lastRxAt_ = now_; haveRx_ = true; send(RSP_RX, 0, d, n + 3);
    }
  }
  // Long press on the board button: tell the host a test message "arrived". It never touches the radio.
  void buttonTest() {
    static const char T[] = "SHTF radio test OK";
    uint8_t p[4 + sizeof(T)]; p[0] = 1; p[1] = p[2] = p[3] = 0; memcpy(p + 4, T, sizeof(T) - 1);
    send(RSP_TEST, 0, p, 4 + sizeof(T) - 1);
  }
  uint32_t waitMs() const { int32_t d = (int32_t)(nextTx_ - now_); return (started_ && d > 0) ? (uint32_t)d : 0; }
  bool configured() const { return configured_; }
  void clearCounters() { txCount_ = rxCount_ = rxBad_ = badIn_ = 0; airTotal_ = 0; haveTx_ = haveRx_ = false; }
  const Config& config() const { return cfg_; }
  uint32_t badIn() const { return badIn_; }
  // Read-only view for the display.
  bool hostLinked(uint32_t now) const { return hostSeen_ && (uint32_t)(now - hostAt_) < 12000; }   // the Messenger asks for STATUS every 5 s
  bool rxOn() const { return rxOn_; }
  uint32_t txCount() const { return txCount_; }
  uint32_t rxCount() const { return rxCount_; }
  uint32_t damaged() const { return rxBad_ + badIn_; }
  uint32_t airTotalMs() const { return airTotal_; }
  bool haveRx() const { return haveRx_; }
  bool haveTx() const { return haveTx_; }
  float lastRssi() const { return lastRssi_; }
  float lastSnr() const { return lastSnr_; }
  uint16_t lastRxLen() const { return lastRxLen_; }
  uint32_t lastRxAt() const { return lastRxAt_; }
  uint32_t lastRestMs() const { return cfg_.noDuty ? 0 : restMs(lastAir_, cfg_.duty); }
  uint32_t lastAirMs() const { return lastAir_; }
  uint16_t lastTxLen() const { return lastTxLen_; }
  uint32_t lastTxAt() const { return lastTxAt_; }

 private:
  void send(uint8_t type, uint8_t seq, const uint8_t* p, size_t n) {
    uint8_t body[MAX_PAYLOAD + 4]; body[0] = type; body[1] = seq; if (n) memcpy(body + 2, p, n);
    uint16_t c = crc16(body, n + 2); body[n + 2] = c >> 8; body[n + 3] = (uint8_t)c;
    uint8_t o[2 * (MAX_PAYLOAD + 4) + 2]; size_t k = 0; o[k++] = 0xC0;
    for (size_t i = 0; i < n + 4; i++) { if (body[i] == 0xC0) { o[k++] = 0xDB; o[k++] = 0xDC; } else if (body[i] == 0xDB) { o[k++] = 0xDB; o[k++] = 0xDD; } else o[k++] = body[i]; }
    o[k++] = 0xC0; out_.write(o, k);
  }
  void err(uint8_t seq, uint8_t code, uint8_t cmd) { uint8_t p[2] = { code, cmd }; send(RSP_ERROR, seq, p, 2); }
  static void w32(uint8_t* p, uint32_t v) { p[0] = v >> 24; p[1] = v >> 16; p[2] = v >> 8; p[3] = (uint8_t)v; }
  void finish() {
    if (over_ || (n_ == 0 && !esc_)) return;
    if (esc_ || n_ < 4) { badIn_++; return; }
    if (crc16(in_, n_ - 2) != (uint16_t)((in_[n_ - 2] << 8) | in_[n_ - 1])) { badIn_++; return; }
    hostAt_ = now_; hostSeen_ = true;
    handle(in_[0], in_[1], in_ + 2, n_ - 4);
  }
  void handle(uint8_t type, uint8_t seq, const uint8_t* p, size_t n) {
    switch (type) {
      case C_HELLO: {
        if (n != 1) return err(seq, E_LENGTH, type);
        uint8_t a[8] = { PROTO, FW_MAJOR, FW_MINOR, FW_PATCH, BOARD_HELTEC_V3, (uint8_t)(caps_ >> 8), (uint8_t)caps_, (uint8_t)MAX_FRAME };
        return send(RSP_HELLO_ACK, seq, a, 8);
      }
      case C_CONFIG: {
        if (n != 12) return err(seq, E_LENGTH, type);
        Config c; c.freqKHz = ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3];
        c.bw = p[4]; c.sf = p[5]; c.cr = p[6]; c.power = (int8_t)p[7]; c.sync = p[8]; c.preamble = p[9]; { uint16_t d = (uint16_t)((p[10] << 8) | p[11]); c.noDuty = (d & 0x8000) != 0; c.duty = d & 0x7FFF; }
        uint8_t e = checkConfig(c, (caps_ & CAP_REGION_US) != 0); if (e) return err(seq, e, type);
        if (!radio_.configure(c)) { configured_ = false; return err(seq, E_RADIO, type); }
        cfg_ = c; configured_ = true; if (c.noDuty) started_ = false;   // override: any rest still running is dropped
         rxOn_ = true; radio_.listen();
        uint8_t a[12]; w32(a, c.freqKHz); a[4] = c.bw; a[5] = c.sf; a[6] = c.cr; a[7] = (uint8_t)c.power; a[8] = c.sync; a[9] = c.preamble; a[10] = (uint8_t)((c.duty >> 8) | (c.noDuty ? 0x80 : 0)); a[11] = (uint8_t)c.duty;
        return send(RSP_CONFIG_OK, seq, a, 12);
      }
      case C_TX: {
        uint8_t r[5];
        if (n < 1 || n > MAX_FRAME) { r[0] = X_SIZE; w32(r + 1, 0); return send(RSP_TX_REFUSED, seq, r, 5); }
        if (!configured_) { r[0] = X_NOT_CONFIGURED; w32(r + 1, 0); return send(RSP_TX_REFUSED, seq, r, 5); }
        uint32_t w = waitMs(); if (w) { r[0] = X_DUTY; w32(r + 1, w); return send(RSP_TX_REFUSED, seq, r, 5); }
        uint32_t air = airtimeMs(cfg_, n);
        if (!radio_.transmit(p, n)) { radio_.listen(); return err(seq, E_RADIO, type); }
        radio_.listen(); txCount_++; airTotal_ += air; lastAir_ = air; lastTxLen_ = (uint16_t)n; lastTxAt_ = now_; haveTx_ = true;
        uint32_t rest = cfg_.noDuty ? 0 : restMs(air, cfg_.duty);
        if (rest) { nextTx_ = now_ + air + rest; started_ = true; }   // the rest is counted from the end of the packet
        uint8_t a[8]; w32(a, air); w32(a + 4, rest); return send(RSP_TX_DONE, seq, a, 8);
      }
      case C_STATUS: {
        uint8_t a[22]; a[0] = configured_; a[1] = rxOn_; w32(a + 2, txCount_); w32(a + 6, rxCount_); w32(a + 10, rxBad_ + badIn_); w32(a + 14, airTotal_); w32(a + 18, waitMs());
        return send(RSP_STATUS, seq, a, 22);
      }
      case C_RX_ON: {
        if (n != 1) return err(seq, E_LENGTH, type);
        rxOn_ = p[0] != 0; if (rxOn_ && configured_) radio_.listen();
        uint8_t a[1] = { type }; return send(RSP_OK, seq, a, 1);
      }
      default: return err(seq, E_UNKNOWN, type);
    }
  }
  Radio& radio_; Sink& out_; uint16_t caps_;
  uint8_t in_[MAX_PAYLOAD + 8]; size_t n_ = 0; bool esc_ = false, over_ = false;
  Config cfg_ = {}; bool configured_ = false, rxOn_ = false, started_ = false;
  bool haveRx_ = false, haveTx_ = false, hostSeen_ = false; float lastRssi_ = 0, lastSnr_ = 0; uint16_t lastRxLen_ = 0, lastTxLen_ = 0;
  uint32_t hostAt_ = 0, lastRxAt_ = 0, lastTxAt_ = 0, lastAir_ = 0;
  uint32_t now_ = 0, nextTx_ = 0, txCount_ = 0, rxCount_ = 0, rxBad_ = 0, badIn_ = 0, airTotal_ = 0;
};

}  // namespace shtf
