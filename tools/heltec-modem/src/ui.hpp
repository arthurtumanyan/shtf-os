// SHTF OS - (c) 2026 Scot D Forshaw. SPDX-License-Identifier: Apache-2.0
// OLED screens for the Heltec V3 (SSD1306 128x64). Short press on PRG shows the next screen; the screen sleeps after a minute.
#pragma once
#include <Arduino.h>
#include <U8g2lib.h>
#include <stdio.h>
#include "modem_core.hpp"

namespace shtf {

static const int PIN_VEXT = 36, PIN_OLED_SDA = 17, PIN_OLED_SCL = 18, PIN_OLED_RST = 21;
enum Screen { S_HOME, S_RADIO, S_ACTIVITY, S_HELP1, S_HELP2, S_HELP3, S_ABOUT, S_COUNT };

class Ui {
 public:
  Ui() : d_(U8G2_R0, PIN_OLED_SCL, PIN_OLED_SDA, PIN_OLED_RST) {}
  void begin() {
    pinMode(PIN_VEXT, OUTPUT); digitalWrite(PIN_VEXT, LOW);   // Vext powers the display
    delay(50);
    d_.begin(); d_.setContrast(180); on_ = true;
    splash();
  }
  void next(uint32_t now) { if (!on_) { wake(now); return; } screen_ = (screen_ + 1) % S_COUNT; wake(now); }
  void wake(uint32_t now) { lastTouch_ = now; if (!on_) { d_.setPowerSave(0); on_ = true; } dirty_ = true; }
  void showTest(uint32_t now) { testAt_ = now; wake(now); }
  void activity(uint32_t now) { if (!on_) wake(now); dirty_ = true; }
  void update(uint32_t now, const Modem& m, const char* ledName) {
    (void)ledName;
    if (on_ && (uint32_t)(now - lastTouch_) > 60000UL) { d_.setPowerSave(1); on_ = false; return; }
    if (!on_) return;
    if (!dirty_ && (uint32_t)(now - drawn_) < 500) return;
    drawn_ = now; dirty_ = false;
    d_.clearBuffer(); d_.setFont(u8g2_font_6x10_tf);
    if (testAt_ && (uint32_t)(now - testAt_) < 3000) { banner("TEST OK", "from the board,", "not over the air"); d_.sendBuffer(); return; }
    switch (screen_) {
      case S_HOME: home(now, m); break;
      case S_RADIO: radioScreen(m); break;
      case S_ACTIVITY: activityScreen(now, m); break;
      case S_HELP1: page("HELP 1/3 Buttons", "Short press:", "  next screen", "Hold 1.5 s:", "  test message to", "  the Messenger"); break;
      case S_HELP2: page("HELP 2/3 Connect", "In SHTF OS (Chrome)", "Messenger > Radio >", "Connect radio, pick", "the usbserial port", "Same settings both ends"); break;
      case S_HELP3: page("HELP 3/3 Rules", "Sealed messages only", "on 868 MHz exempt", "channels, never on ham", "bands. The radio rests", "after each message."); break;
      default: about(); break;
    }
    footer();
    d_.sendBuffer();
  }

 private:
  static const char* dots(uint32_t now) { static const char* f[4] = { ".  ", ".. ", "...", "   " }; return f[(now / 400) & 3]; }
  void splash() {
    d_.clearBuffer();
    d_.setFont(u8g2_font_logisoso20_tr); d_.drawStr(8, 28, "SHTF OS");
    d_.setFont(u8g2_font_6x10_tf); d_.drawStr(8, 44, "LoRa radio modem"); char v[24]; snprintf(v, sizeof v, "firmware %u.%u.%u", FW_MAJOR, FW_MINOR, FW_PATCH); d_.drawStr(8, 58, v);
    d_.sendBuffer(); delay(1500);
  }
  void title(const char* t) { d_.setFont(u8g2_font_6x10_tf); d_.drawBox(0, 0, 128, 11); d_.setDrawColor(0); d_.drawStr(3, 9, t); d_.setDrawColor(1); }
  void line(int row, const char* t) { d_.drawStr(0, 21 + row * 10, t); }
  void page(const char* t, const char* a, const char* b, const char* c, const char* e, const char* f) { title(t); line(0, a); line(1, b); line(2, c); line(3, e); line(4, f); }
  void banner(const char* a, const char* b, const char* c) { d_.setFont(u8g2_font_logisoso20_tr); d_.drawStr(8, 26, a); d_.setFont(u8g2_font_6x10_tf); d_.drawStr(8, 42, b); d_.drawStr(8, 54, c); }
  void footer() { char b[20]; snprintf(b, sizeof b, "%u/%u", screen_ + 1, (unsigned)S_COUNT); d_.drawStr(128 - 6 * (int)strlen(b), 64, b); }
  void home(uint32_t now, const Modem& m) {
    char b[32]; title("SHTF OS radio modem");
    line(0, m.hostLinked(now) ? "USB: linked to Messenger" : "USB: waiting for host");
    if (m.configured()) { const Config& c = m.config(); snprintf(b, sizeof b, "%u.%03u MHz SF%u BW%s", (unsigned)(c.freqKHz / 1000), (unsigned)(c.freqKHz % 1000), c.sf, c.bw == 0 ? "62" : c.bw == 1 ? "125" : c.bw == 2 ? "250" : "500"); line(1, b); }
    else line(1, "Radio: not set up yet");
    uint32_t w = m.waitMs();
    if (!m.configured()) line(2, "Connect in Messenger");
    else if (w) { snprintf(b, sizeof b, "Resting %lus (duty)", (unsigned long)((w + 999) / 1000)); line(2, b); d_.drawFrame(0, 36, 128, 6); uint32_t tot = m.lastAirMs() ? (uint32_t)((uint64_t)m.lastAirMs() * (1000 - m.config().duty) / m.config().duty) : w; if (tot < w) tot = w; d_.drawBox(1, 37, (int)(126UL * (tot - w) / tot), 4); }
    else line(2, m.rxOn() ? "Ready: listening" : "Ready: receive off");
    snprintf(b, sizeof b, "sent %lu  heard %lu", (unsigned long)m.txCount(), (unsigned long)m.rxCount()); line(3, b);
    d_.drawStr(0, 64, "Press: next  Hold: test");
  }
  void radioScreen(const Modem& m) {
    char b[32]; title("Radio settings");
    if (!m.configured()) { line(0, "Not set up yet."); line(1, "Messenger > Radio >"); line(2, "Connect radio"); return; }
    const Config& c = m.config();
    snprintf(b, sizeof b, "Freq %u.%03u MHz", (unsigned)(c.freqKHz / 1000), (unsigned)(c.freqKHz % 1000)); line(0, b);
    snprintf(b, sizeof b, "SF%u  CR4/%u  %s kHz", c.sf, c.cr - 4, c.bw == 0 ? "62.5" : c.bw == 1 ? "125" : c.bw == 2 ? "250" : "500"); line(1, b);
    snprintf(b, sizeof b, "Power %d dBm  sync %02X", c.power, c.sync); line(2, b);
    snprintf(b, sizeof b, "Duty limit %u.%u %%", c.duty / 10, c.duty % 10); line(3, b);
    snprintf(b, sizeof b, "117 B = %lu ms on air", (unsigned long)airtimeMs(c, 117)); line(4, b);
  }
  void activityScreen(uint32_t now, const Modem& m) {
    char b[32]; title("Activity");
    if (m.haveTx()) { snprintf(b, sizeof b, "TX %uB %lums %lus ago", m.lastTxLen(), (unsigned long)m.lastAirMs(), (unsigned long)((now - m.lastTxAt()) / 1000)); line(0, b); } else line(0, "TX: nothing sent yet");
    if (m.haveRx()) { snprintf(b, sizeof b, "RX %uB %lus ago", m.lastRxLen(), (unsigned long)((now - m.lastRxAt()) / 1000)); line(1, b); snprintf(b, sizeof b, "RSSI %d dBm SNR %d dB", (int)m.lastRssi(), (int)m.lastSnr()); line(2, b); } else { line(1, "RX: nothing heard yet"); line(2, ""); }
    snprintf(b, sizeof b, "Total sent %lu heard %lu", (unsigned long)m.txCount(), (unsigned long)m.rxCount()); line(3, b);
    snprintf(b, sizeof b, "Damaged %lu  air %lus", (unsigned long)m.damaged(), (unsigned long)(m.airTotalMs() / 1000)); line(4, b);
  }
  void about() {
    char b[32]; title("About");
    line(0, "SHTF OS radio modem"); snprintf(b, sizeof b, "Firmware %u.%u.%u  proto %u", FW_MAJOR, FW_MINOR, FW_PATCH, PROTO); line(1, b);
    line(2, "Heltec WiFi LoRa 32 V3"); line(3, "Apache-2.0"); line(4, "github.com/forshaws/shtf-os");
  }
  U8G2_SSD1306_128X64_NONAME_F_SW_I2C d_;
  uint8_t screen_ = 0; bool on_ = false, dirty_ = true; uint32_t lastTouch_ = 0, drawn_ = 0, testAt_ = 0;
};

}  // namespace shtf
