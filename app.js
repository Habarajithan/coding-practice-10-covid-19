const express = require('express')
const app = express()

const {open} = require('sqlite')
const sqlite3 = require('sqlite3')

const path = require('path')
const dbPath = path.join(__dirname, 'covid19IndiaPortal.db')

const bcrypt = require('bcrypt')

const jwt = require('jsonwebtoken')

let db
const initializeDBServer = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    })
    app.listen(3000, () => {
      console.log('Server running at: http://localhost:3000/')
    })
  } catch (e) {
    console.log(`DB Server Error: ${e.message}`)
    process.exit(1)
  }
}

initializeDBServer()

//built-in mw function to parse data
app.use(express.json())

//convertSnakeCaseToCamelCase(middleware function)
const convertSnakeCaseToCamelCase1 = dbObject => {
  return {
    stateId: dbObject.state_id,
    stateName: dbObject.state_name,
    population: dbObject.population,
  }
}

const convertSnakeCaseToCamelCase2 = dbObject => {
  return {
    districtId: dbObject.district_id,
    districtName: dbObject.district_name,
    stateId: dbObject.state_id,
    cases: dbObject.cases,
    cured: dbObject.cured,
    active: dbObject.active,
    deaths: dbObject.deaths,
  }
}

//API-1: login user api
app.post('/login/', async (request, response) => {
  const {username, password} = request.body
  const getUserDetailQuery = `SELECT * FROM user WHERE username='${username}';`
  const dbUser = await db.get(getUserDetailQuery)
  if (dbUser === undefined) {
    response.status(400)
    response.send('Invalid user')
  } else {
    const isPasswordMatched = await bcrypt.compare(password, dbUser.password)
    if (isPasswordMatched === false) {
      response.status(400)
      response.send('Invalid password')
    } else {
      const payload = {username: username}
      const jwtToken = await jwt.sign(payload, 'SECRET')
      response.send({jwtToken})
    }
  }
})

//MiddleWare function
const authenticateToken = (request, response, next) => {
  const authHead = request.headers['authorization']
  let jwtToken
  if (authHead !== undefined) {
    jwtToken = authHead.split(' ')[1]
  }
  if (jwtToken === undefined) {
    response.status(401)
    response.send('Invalid JWT Token')
  } else {
    jwt.verify(jwtToken, 'SECRET', async (error, payload) => {
      if (error) {
        response.status(401)
        response.send('Invalid JWT Token')
      } else {
        next()
      }
    })
  }
}

//API-2: get a list of states
app.get('/states/', authenticateToken, async (request, response) => {
  const getStatesQuery = `SELECT * FROM state;`
  const dbResponse = await db.all(getStatesQuery)
  response.send(dbResponse.map(i => convertSnakeCaseToCamelCase1(i)))
})

//API-3: Returns a state based on the state ID
app.get('/states/:stateId/', authenticateToken, async (request, response) => {
  const {stateId} = request.params
  const getStateQuery = `SELECT * FROM state WHERE state_id=${stateId};`
  const dbResponse = await db.get(getStateQuery)
  if (dbResponse === undefined) {
    response.status(404)
    response.send('State Not Found')
  } else {
    response.send(convertSnakeCaseToCamelCase1(dbResponse))
  }
})

//API-4: Create a district in the district table, district_id is auto-incremented
app.post('/districts/', authenticateToken, async (request, response) => {
  const {districtName, stateId, cases, cured, active, deaths} = request.body
  const getDistrictQuery = `SELECT * FROM district WHERE district_name='${districtName}';`
  const dbDistrict = await db.get(getDistrictQuery)
  if (dbDistrict !== undefined) {
    response.status(400)
    response.send('District already exists')
  } else {
    const createDistrictQuery = `INSERT INTO district (district_name, state_id, cases, cured, active, deaths)
                                 VALUES ('${districtName}', ${stateId}, ${cases}, ${cured}, ${active}, ${deaths});`
    await db.run(createDistrictQuery)
    response.send('District Successfully Added')
  }
})

//API-5: Returns a district based on the district ID
app.get(
  '/districts/:districtId/',
  authenticateToken,
  async (request, response) => {
    const {districtId} = request.params
    const getDistrictQuery = `SELECT * FROM district WHERE district_id=${districtId};`
    const dbResponse = await db.get(getDistrictQuery)
    response.send(convertSnakeCaseToCamelCase2(dbResponse))
  },
)

//API-6: Deletes a district from the district table based on the district ID
app.delete(
  '/districts/:districtId/',
  authenticateToken,
  async (request, response) => {
    const {districtId} = request.params
    const deleteDistrictQuery = `DELETE FROM district WHERE district_id=${districtId};`
    await db.run(deleteDistrictQuery)
    response.send('District Removed')
  },
)

//API-7: Updates the details of a specific district based on the district ID
app.put(
  '/districts/:districtId/',
  authenticateToken,
  async (request, response) => {
    const {districtId} = request.params
    const {districtName, stateId, cases, cured, active, deaths} = request.body
    const updateDistrictQuery = `UPDATE district SET district_name='${districtName}', state_id=${stateId}, cases=${cases}, cured=${cured}, active=${active}, deaths=${deaths}
                                 WHERE district_id=${districtId};`
    await db.run(updateDistrictQuery)
    response.send('District Details Updated')
  },
)

//API-8: Returns the statistics of total cases, cured, active, deaths of a specific state based on state ID
app.get(
  '/states/:stateId/stats/',
  authenticateToken,
  async (request, response) => {
    const {stateId} = request.params
    const getStatisticsQuery = `SELECT SUM(cases) as totalCases, SUM(cured) as totalCured, SUM(active) as totalActive, SUM(deaths) as totalDeaths FROM district WHERE state_id=${stateId};`
    const dbResponse = await db.get(getStatisticsQuery)
    response.send(dbResponse)
  },
)

module.exports = app
