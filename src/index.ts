import express , {Express , Request , Response } from 'express'
import { logger } from './middleware/logger';
import router from './routes/router';
const app : Express = express(); 
const port : number = 3000;
app.use(express.json());
app.use(logger)

app.use('/home' , router)


app.listen(port , ()=>{
    console.log(`Server is running on http://localhost:${port}`)
})