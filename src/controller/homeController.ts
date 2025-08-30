import { Request, Response } from "express";

  const getHome =(req: Request, res: Response) => {
    res.send("Welcome to TypeScript Express Server ");
  }
  const getName = (req: Request , res: Response) =>{
    if(req.params.name === "sujeet") {
        res.send("Hi I am the your friend")
    }
    else{
        res.send("I am your Enemy")
    }
  }

export const homeController = {getHome , getName};
