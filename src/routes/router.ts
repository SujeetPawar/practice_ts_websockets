import express from 'express'
import { homeController } from '../controller/homeController'

const router = express.Router(); 

router.get("/" , homeController.getHome)
router.get("/:name" , homeController.getName)



export default router;