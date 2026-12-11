const fs = require("node:fs");
const path = require("node:path");
const { withDangerousMod } = require("@expo/config-plugins");

const PLAYER_RELATIVE_PATH = path.join(
  "android",
  "src",
  "main",
  "java",
  "expo",
  "modules",
  "audio",
  "AudioPlayer.kt",
);

const MARKER = "installAudioEnhancements()";

const FIELDS = `
  // Six equalizer: +5 dB no volume geral, com um realce suave de graves e de
  // voz para o som ficar mais cheio, limpo e sem distorcer.
  private var sixLoudnessEnhancer: android.media.audiofx.LoudnessEnhancer? = null
  private var sixEqualizer: android.media.audiofx.Equalizer? = null

  private fun releaseAudioEnhancements() {
    try { sixLoudnessEnhancer?.release() } catch (_: Exception) {}
    try { sixEqualizer?.release() } catch (_: Exception) {}
    sixLoudnessEnhancer = null
    sixEqualizer = null
  }

  private fun applyAudioEnhancements(audioSessionId: Int) {
    if (audioSessionId == 0) return
    releaseAudioEnhancements()
    try {
      sixLoudnessEnhancer = android.media.audiofx.LoudnessEnhancer(audioSessionId).apply {
        setTargetGain(500) // +5 dB
        enabled = true
      }
    } catch (error: Exception) {
      Log.w("SixEqualizer", "LoudnessEnhancer indisponível: \${error.message}")
    }
    try {
      sixEqualizer = android.media.audiofx.Equalizer(0, audioSessionId).apply {
        // Graves mais presentes e voz à frente, sempre dentro do limite do aparelho.
        val preset = shortArrayOf(450, 400, 150, 250, 200)
        val range = bandLevelRange
        val count = numberOfBands.toInt().coerceAtMost(preset.size)
        for (band in 0 until count) {
          setBandLevel(band.toShort(), preset[band].coerceIn(range[0], range[1]))
        }
        enabled = true
      }
    } catch (error: Exception) {
      Log.w("SixEqualizer", "Equalizer indisponível: \${error.message}")
    }
  }

  private fun installAudioEnhancements() {
    try { applyAudioEnhancements(ref.audioSessionId) } catch (_: Exception) {}
    ref.addListener(object : Player.Listener {
      override fun onAudioSessionIdChanged(audioSessionId: Int) {
        applyAudioEnhancements(audioSessionId)
      }
    })
  }
`;

module.exports = function withSixAudioEnhancements(config) {
  return withDangerousMod(config, ["android", async (config) => {
    const projectRoot = config.modRequest.projectRoot;
    const playerPath = path.join(projectRoot, "node_modules", "expo-audio", PLAYER_RELATIVE_PATH);
    if (!fs.existsSync(playerPath)) {
      throw new Error(`expo-audio AudioPlayer.kt não encontrado: ${playerPath}`);
    }
    let source = fs.readFileSync(playerPath, "utf8");
    if (!source.includes(MARKER)) {
      if (!source.includes("    addPlayerListeners()")) {
        throw new Error("expo-audio AudioPlayer.kt mudou: init/addPlayerListeners não encontrado");
      }
      source = source.replace("    addPlayerListeners()", `    addPlayerListeners()\n    ${MARKER}`, 1);
      if (!source.includes("  fun setVolume(volume: Float?)")) {
        throw new Error("expo-audio AudioPlayer.kt mudou: setVolume não encontrado");
      }
      source = source.replace("  fun setVolume(volume: Float?)", `${FIELDS}\n  fun setVolume(volume: Float?)`, 1);
      fs.writeFileSync(playerPath, source, "utf8");
    }
    const verified = fs.readFileSync(playerPath, "utf8");
    for (const required of [MARKER, "setTargetGain(500)", "android.media.audiofx.Equalizer"]) {
      if (!verified.includes(required)) {
        throw new Error(`Six equalizer não foi aplicado em AudioPlayer.kt (faltou ${required})`);
      }
    }
    return config;
  }]);
};
