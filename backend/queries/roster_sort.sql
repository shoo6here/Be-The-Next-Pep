-- 26인 명단 조회 시 사용할 정렬 기준 2가지.
-- 지금은 DB가 실제로 연결되어 있지 않아서 lib/team-rosters.ts에서 이 로직을
-- 그대로 TypeScript 함수로 옮겨 쓰고 있다 (sortByPosition / sortByNumber).
-- 나중에 실제 Postgres를 붙이면 이 쿼리를 그대로 라우터에서 실행하면 된다.

-- ⚠️ 참고: 현재 schema.sql 데이터에 Facundo Medina(DF)와 Enzo Fernández(MF)가
--    둘 다 back_number = 24 로 들어가 있다. 실제 스쿼드에서는 있을 수 없는
--    번호 중복이니 schema.sql에서 둘 중 하나는 다른 번호로 수정 필요.

-- 1) 포지션순 정렬 (GK → DF → MF → FW, 같은 포지션 내에서는 등번호 오름차순)
SELECT name, position, back_number
FROM players
WHERE team_id = (SELECT id FROM teams WHERE country_code = 'ARG')
ORDER BY
  CASE position
    WHEN 'GK' THEN 1
    WHEN 'DF' THEN 2
    WHEN 'MF' THEN 3
    WHEN 'FW' THEN 4
  END,
  back_number ASC;

-- 2) 등번호순 정렬
SELECT name, position, back_number
FROM players
WHERE team_id = (SELECT id FROM teams WHERE country_code = 'ARG')
ORDER BY back_number ASC;
