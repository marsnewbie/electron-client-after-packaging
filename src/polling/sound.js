const player = require("play-sound")();
const path = require("path");

function playReminderSound() {
  let soundPath;
  if (process && process.resourcesPath) {
    soundPath = path.join(process.resourcesPath, "sounds/order_bell.mp3");
  } else {
    soundPath = path.join(__dirname, "../../sounds/order_bell.mp3");
  }
  player.play(soundPath, (err) => {
    if (err) {
      console.error("🔕 Failed to play reminder sound:", err);
    } else {
      console.log("🔔 Reminder sound played successfully.");
    }
  });
}

module.exports = { playReminderSound };
