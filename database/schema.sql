-- ============================================================
-- BeTheNextPep 데이터베이스 스키마 (SQLite 버전)
--
-- Postgres에서 SQLite로 전환. 서버 설치/기동(brew services), createdb,
-- 연결 계정/비밀번호 같은 게 전부 필요 없어짐 — DB가 그냥 파일 하나(betnp.db)임.
--
-- ⚠️ 선수 명단(players)은 이 파일에서 INSERT하지 않습니다.
--    database/squad.xlsx 가 선수 데이터의 유일한 소스이고,
--    backend/scripts/import_squad_xlsx.py 스크립트로 DB에 채워넣습니다.
--
-- 적용 순서:
--   sqlite3 database/betnp.db < database/schema.sql
--   cd backend && python scripts/generate_traits.py ../database/squad.xlsx   (선택: 장단점 자동 채우기)
--   cd backend && python scripts/import_squad_xlsx.py ../database/squad.xlsx
--
-- squad.xlsx 필수 컬럼(4번째 행이 헤더): 나라, 등번호, 이름, 포지션, 나이, 소속팀,
-- PAC, SHO, PAS, DRI, DEF, PHY (뒤 6개는 없어도 되고, 없으면 70으로 채워짐)
-- 포지션 코드: GK, FB, DF, MF, AMF, FW
-- "Traits" 시트(장점/장점2/장점3/단점1/단점2/단점3)는 있으면 같이 가져오고,
-- 없으면 players.strength_*/weakness_* 컬럼은 NULL로 남는다.
-- ============================================================

PRAGMA foreign_keys = ON;

DROP TABLE IF EXISTS tactic_presets;
DROP TABLE IF EXISTS matches;
DROP TABLE IF EXISTS team_tactics;
DROP TABLE IF EXISTS players;
DROP TABLE IF EXISTS teams;

-- 1. National Teams Table (teams)
CREATE TABLE teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    country_code TEXT UNIQUE NOT NULL,  -- e.g., KOR, ARG
    name TEXT NOT NULL,                 -- Country Name in English
    group_name TEXT,                    -- Group Allocation (A~L)
    base_formation TEXT DEFAULT '4-3-3',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 2. Individual Player Stats Table (players) -> FIFA Style (PAC, SHO, PAS, DRI, DEF, PHY)
CREATE TABLE players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    position TEXT NOT NULL,             -- GK, FB, DF, MF, AMF, FW
    back_number INTEGER,                -- 일부 국가는 미확인이라 nullable
    age INTEGER,
    club TEXT,
    height INTEGER,  -- 신장(cm)
    weight INTEGER,  -- 몸무게(kg)
    -- FIFA 6-axis Individual Attributes (0~99)
    pac INTEGER DEFAULT 70,
    sho INTEGER DEFAULT 70,
    pas INTEGER DEFAULT 70,
    dri INTEGER DEFAULT 70,
    def INTEGER DEFAULT 70,
    phy INTEGER DEFAULT 70,
    -- 장점/단점 3개씩 (backend/scripts/generate_traits.py가 squad.xlsx의
    -- "Traits" 시트에 채워넣은 값을 import_squad_xlsx.py가 그대로 가져옴)
    strength_1 TEXT,
    strength_2 TEXT,
    strength_3 TEXT,
    weakness_1 TEXT,
    weakness_2 TEXT,
    weakness_3 TEXT,
    overall INTEGER,  -- squad.xlsx의 OVR(M열) 값을 그대로 저장 (프론트에서 재계산 안 함)
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- 3. Team Tactical Metrics Table (team_tactics) -> Tactical 6-axis (ATK, PAS, WID, PRS, DEF, END)
CREATE TABLE team_tactics (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id INTEGER REFERENCES teams(id) ON DELETE CASCADE,
    tactical_name TEXT DEFAULT 'Default Tactics',
    -- Tactical 6-axis Metrics (0~100)
    atk INTEGER DEFAULT 50,
    pas INTEGER DEFAULT 50,
    wid INTEGER DEFAULT 50,
    prs INTEGER DEFAULT 50,
    def INTEGER DEFAULT 50,
    end INTEGER DEFAULT 50,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);


-- ========================================================
-- 4. 2026 World Cup 48 Participating Nations INSERT
--    (2025.12.5 최종 확정 조 편성 기준, Group A~L)
-- ========================================================
INSERT INTO teams (country_code, name, group_name, base_formation) VALUES
-- Group A
('MEX', 'Mexico', 'A', '4-3-3'),
('RSA', 'South Africa', 'A', '4-2-3-1'),
('KOR', 'South Korea', 'A', '4-2-3-1'),
('CZE', 'Czech Republic', 'A', '4-2-3-1'),
-- Group B
('CAN', 'Canada', 'B', '3-4-3'),
('BIH', 'Bosnia and Herzegovina', 'B', '4-2-3-1'),
('QAT', 'Qatar', 'B', '4-2-3-1'),
('SUI', 'Switzerland', 'B', '4-2-3-1'),
-- Group C
('BRA', 'Brazil', 'C', '4-2-3-1'),
('MAR', 'Morocco', 'C', '4-3-3'),
('HAI', 'Haiti', 'C', '4-4-2'),
('SCO', 'Scotland', 'C', '4-3-3'),
-- Group D
('USA', 'United States', 'D', '4-3-3'),
('PAR', 'Paraguay', 'D', '4-4-2'),
('AUS', 'Australia', 'D', '4-2-3-1'),
('TUR', 'Turkey', 'D', '4-2-3-1'),
-- Group E
('GER', 'Germany', 'E', '4-2-3-1'),
('CUW', 'Curacao', 'E', '4-4-2'),
('CIV', 'Ivory Coast', 'E', '4-3-3'),
('ECU', 'Ecuador', 'E', '4-4-2'),
-- Group F
('NED', 'Netherlands', 'F', '4-3-3'),
('JPN', 'Japan', 'F', '3-4-2-1'),
('SWE', 'Sweden', 'F', '4-4-2'),
('TUN', 'Tunisia', 'F', '4-3-3'),
-- Group G
('BEL', 'Belgium', 'G', '3-4-3'),
('EGY', 'Egypt', 'G', '4-3-3'),
('IRN', 'Iran', 'G', '4-4-2'),
('NZL', 'New Zealand', 'G', '4-4-2'),
-- Group H
('ESP', 'Spain', 'H', '4-3-3'),
('CPV', 'Cape Verde', 'H', '4-4-2'),
('KSA', 'Saudi Arabia', 'H', '3-4-3'),
('URU', 'Uruguay', 'H', '4-3-3'),
-- Group I
('FRA', 'France', 'I', '4-3-3'),
('SEN', 'Senegal', 'I', '4-3-3'),
('IRQ', 'Iraq', 'I', '4-2-3-1'),
('NOR', 'Norway', 'I', '4-3-3'),
-- Group J
('ARG', 'Argentina', 'J', '4-3-3'),
('ALG', 'Algeria', 'J', '4-3-3'),
('AUT', 'Austria', 'J', '4-2-3-1'),
('JOR', 'Jordan', 'J', '5-3-2'),
-- Group K
('POR', 'Portugal', 'K', '4-3-3'),
('COD', 'DR Congo', 'K', '4-4-2'),
('UZB', 'Uzbekistan', 'K', '3-4-3'),
('COL', 'Colombia', 'K', '4-2-3-1'),
-- Group L
('ENG', 'England', 'L', '4-3-3'),
('CRO', 'Croatia', 'L', '4-3-3'),
('GHA', 'Ghana', 'L', '4-2-3-1'),
('PAN', 'Panama', 'L', '5-4-1');


-- ========================================================
-- 5. Key Teams Initial Tactical Metrics INSERT
-- ========================================================
INSERT INTO team_tactics (team_id, tactical_name, atk, pas, wid, prs, def, end)
VALUES
((SELECT id FROM teams WHERE country_code = 'ARG'), 'Argentina Base Tactics', 88, 90, 82, 85, 84, 88),
((SELECT id FROM teams WHERE country_code = 'KOR'), 'South Korea RSA Match Record', 58, 60, 52, 34, 40, 55),
((SELECT id FROM teams WHERE country_code = 'RSA'), 'South Africa Base Tactics', 65, 70, 60, 75, 62, 70);

-- ========================================================
-- 6. Players 테이블은 여기서 INSERT하지 않는다.
--    database/squad.xlsx + backend/scripts/import_squad_xlsx.py 로 채워넣는다.
-- ========================================================

-- ========================================================
-- 7. 2026 FIFA 월드컵 실제 경기 스코어보드 (104경기)
--    database/matches.xlsx + backend/scripts/import_matches_xlsx.py 로 채워넣는다.
--    (이 파일에서 INSERT 안 함 — squad.xlsx와 동일한 방식)
-- ========================================================
CREATE TABLE matches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stage TEXT NOT NULL,              -- 'group' | 'round_of_32' | 'round_of_16' | 'quarterfinal' | 'semifinal' | 'third_place' | 'final'
    group_name TEXT,                  -- 조별리그면 'A'~'L', 토너먼트면 NULL
    match_date TEXT,                  -- 'YYYY-MM-DD'
    home_country_code TEXT NOT NULL REFERENCES teams(country_code),
    away_country_code TEXT NOT NULL REFERENCES teams(country_code),
    home_score INTEGER NOT NULL,
    away_score INTEGER NOT NULL,
    went_to_extra_time INTEGER DEFAULT 0,   -- 0/1
    went_to_penalties INTEGER DEFAULT 0,    -- 0/1
    penalty_home_score INTEGER,
    penalty_away_score INTEGER,
    venue TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ========================================================
-- 8. 유저가 저장한 전술 프리셋 (전술 보드에서 "전술 저장" 시 여기 쌓인다)
-- ========================================================
CREATE TABLE tactic_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    country_code TEXT NOT NULL REFERENCES teams(country_code),
    name TEXT NOT NULL,
    formation TEXT NOT NULL,
    lineup_json TEXT NOT NULL,     -- Record<slotId, playerId|null>을 JSON 문자열로
    settings_json TEXT NOT NULL,   -- TacticalSettings를 JSON 문자열로
    stats_json TEXT NOT NULL,      -- HexStats를 JSON 문자열로
    pass_frequency INTEGER DEFAULT 50,   -- 실시간 경기 엔진 전용 옵션
    tackle_frequency INTEGER DEFAULT 50, -- 실시간 경기 엔진 전용 옵션
    note TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
