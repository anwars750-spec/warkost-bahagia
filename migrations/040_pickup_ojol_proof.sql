CREATE TABLE pickup_proofs(
  order_id BIGINT UNSIGNED PRIMARY KEY,
  admin_id BIGINT UNSIGNED NOT NULL,
  media_id CHAR(36) NOT NULL UNIQUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_pickup_proof_order FOREIGN KEY(order_id) REFERENCES orders(id),
  CONSTRAINT fk_pickup_proof_admin FOREIGN KEY(admin_id) REFERENCES users(id),
  CONSTRAINT fk_pickup_proof_media FOREIGN KEY(media_id) REFERENCES media_assets(id)
) ENGINE=InnoDB;
