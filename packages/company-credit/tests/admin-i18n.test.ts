import { strict as assert } from "node:assert";
import { test } from "node:test";
import { creditMessage } from "../src/admin/i18n/messages";

test("French account and ledger labels keep available credit distinct from holds", () => {
  assert.equal(creditMessage("Available", "fr-FR"), "Disponible");
  assert.equal(creditMessage("Reserved", "fr"), "Réservé");
  assert.equal(creditMessage("Hold released", "fr"), "Réservation libérée");
  assert.equal(creditMessage("Unknown user", "fr"), "Utilisateur inconnu");
});
test("Merchant movement reasons remain unchanged and other languages fall back to English", () => {
  const reason = "Adjustment INV-42 approved on 15 Dec";
  assert.equal(creditMessage(reason, "fr"), reason);
  assert.equal(creditMessage("Amount", "en-GB"), "Amount");
  assert.equal(creditMessage("Amount", "de"), "Amount");
});
