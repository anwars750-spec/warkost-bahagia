ALTER TABLE orders ADD COLUMN pickup_method ENUM('SELF','OJOL') NULL AFTER fulfillment_type;
