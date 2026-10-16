CREATE TABLE IF NOT EXISTS design_credits (user_id TEXT NOT NULL,kind TEXT NOT NULL,balance INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL,PRIMARY KEY(user_id,kind));
CREATE TABLE IF NOT EXISTS delivery_claims (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,entitlement_id TEXT NOT NULL,server_id TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'QUEUED',created_at INTEGER NOT NULL,delivered_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS idx_delivery_entitlement ON delivery_claims(entitlement_id);

UPDATE products SET available=0,status='ARCHIVED' WHERE type IN ('NAME_COLOR','NAME_GRADIENT','NAME_RAINBOW') OR id IN ('name_color_custom','name_gradient','name_rainbow');
UPDATE products SET available=0,status='ARCHIVED' WHERE id IN ('badge_supporter','name_glyph_prime','background_mechanical','background_arcane','background_dark','background_season2','tag_mol');
UPDATE subscription_plans SET active=0;

INSERT OR REPLACE INTO products (id,type,display_name,description,price_minor,currency,entitlement_key,available,category,rarity,permanent,status,metadata_json,sort_order) VALUES
 ('nickname_design_once','NAME_DESIGN_TOKEN','Дизайн ника','Одна полная настройка ника: цвет, градиент, rainbow и стиль. Для повторного изменения нужна новая покупка.',15000,'RUB','NAME_DESIGN_TOKEN',1,'NICKNAME_DESIGN','EPIC',0,'AVAILABLE','{"creditKind":"NICKNAME_DESIGN"}',10),
 ('custom_tag_once','TAG_DESIGN_TOKEN','Личный тег','Создание и одна настройка собственного тега перед ником.',15500,'RUB','TAG_DESIGN_TOKEN',1,'TAGS','EPIC',0,'AVAILABLE','{"creditKind":"CUSTOM_TAG"}',20),
 ('minecraft_projectile_test','GAME_ITEM','Снаряд','Игровой предмет. После покупки выберите сервер и запросите выдачу в профиле.',9900,'RUB','GAME_ITEM_PROJECTILE',1,'MINECRAFT_ITEMS','RARE',0,'AVAILABLE','{"delivery":"PROFILE_CLAIM","item":"projectile","test":true}',30),
 ('claim_chunk_test','GAME_SERVICE','Приватный чанк — тест','Тестовая услуга покупки дополнительного чанка. Активация через профиль.',12900,'RUB','SERVICE_CHUNK',1,'SERVER_SERVICES','EPIC',0,'COMING_SOON','{"delivery":"PROFILE_CLAIM","test":true}',40),
 ('particles_test','PLAYER_EFFECT','Частицы — тест','Косметические частицы вокруг игрока. Демонстрационная позиция, выдача пока отключена.',11900,'RUB','EFFECT_PARTICLES',1,'PLAYER_EFFECTS','RARE',0,'COMING_SOON','{"test":true}',50),
 ('pet_test','PLAYER_PET','Питомец — тест','Косметический питомец игрока. Демонстрационная позиция, выдача пока отключена.',17900,'RUB','PET_BASIC',1,'PETS','EPIC',0,'COMING_SOON','{"test":true}',60);
