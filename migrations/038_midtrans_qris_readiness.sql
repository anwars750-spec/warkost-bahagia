-- Preparation only. Requires separately approved checkpoint and migration execution.
-- Additive; never rewrites orders/payments or migration 037.
CREATE TABLE midtrans_qris_tracking (
  payment_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  merchant_id VARCHAR(64) NOT NULL,
  created_at DATETIME NOT NULL,
  next_check_at DATETIME NULL,
  charge_attempted_at DATETIME NULL,
  INDEX idx_midtrans_due (next_check_at,payment_id),
  FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB;

CREATE TABLE midtrans_qris_callback_evidence (
  payment_id BIGINT UNSIGNED NOT NULL,
  evidence_hash CHAR(64) NOT NULL,
  reported_status VARCHAR(32) NOT NULL,
  transaction_reference VARCHAR(64) NOT NULL,
  observed_amount BIGINT UNSIGNED NOT NULL,
  settled_at DATETIME NULL,
  received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(payment_id,evidence_hash),
  FOREIGN KEY (payment_id) REFERENCES payments(id)
) ENGINE=InnoDB;

CREATE TABLE midtrans_qris_attention (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  payment_id BIGINT UNSIGNED NOT NULL,
  reason VARCHAR(64) NOT NULL,
  observed_status VARCHAR(32) NOT NULL,
  transaction_reference VARCHAR(64) NULL,
  observed_amount BIGINT UNSIGNED NULL,
  settled_at DATETIME NULL,
  evidence_hash CHAR(64) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  reviewed_by BIGINT UNSIGNED NULL,
  UNIQUE KEY(payment_id,reason),
  INDEX idx_midtrans_attention_open (reviewed_at,id),
  FOREIGN KEY (payment_id) REFERENCES payments(id),
  FOREIGN KEY (reviewed_by) REFERENCES users(id)
) ENGINE=InnoDB;

INSERT IGNORE INTO settings(`key`,value) VALUES('midtrans_qris_new_enabled','false');
